/**
 * AI Virtual Try-On Route
 *
 * Express port of apps/web/app/api/ai/virtual-tryon/route.ts
 * Supports body-analysis, outfit-fit, enhancement, generate-outfit-image
 */

const express = require('express');
const router = express.Router();
const { GoogleGenAI } = require('@google/genai');
const OpenAI = require('openai');
const crypto = require('crypto');
const logger = require('../lib/logger');
const { logFunnelEvent } = require('../lib/funnel');
const { hashVisitor, sanitizeShareId, sanitizeLookSlug } = require('../lib/share-attribution');
const { cacheGet, cacheSet } = require('../lib/cache');
const youcamVto = require('../lib/youcam-vto');
const clothsyTryon = require('../lib/clothsy-tryon');
const sandbase = require('../lib/sandbase');
const { runGeminiTryOn } = require('../lib/gemini-tryon');

// ── Caching: fingerprint photo data to avoid redundant Venice API calls ──
let redis = null;
function getRedis() {
  if (!redis) {
    const Redis = require('ioredis');
    redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
  }
  return redis;
}

const CACHE_TTL = 30 * 60; // 30 minutes

function photoFingerprint(photoData) {
  // Hash first 1KB + last 1KB + file size — fast, collision-resistant enough
  const front = photoData.slice(0, 1024);
  const back = photoData.length > 1024 ? photoData.slice(-1024) : '';
  return crypto.createHash('sha256').update(`${photoData.length}|${front}|${back}`).digest('hex');
}

const FREE_RENDER_CACHE_TTL_MS = 30 * 60 * 1000;

function freeRenderProviderChain() {
  return [
    clothsyTryon.isConfigured() ? 'clothsy' : '',
    process.env.NEON_AI_BASE_URL && process.env.NEON_AI_API_KEY ? 'neon' : '',
    'venice',
  ].filter(Boolean).join('+');
}

function freeRenderCacheKey(data) {
  const hash = crypto.createHash('sha256');
  const items = Array.isArray(data?.items)
    ? data.items.map((item) => ({
        name: item?.name || '',
        description: item?.description || '',
        imageUrl: item?.imageUrl || item?.productSrc || item?.cover || '',
      }))
    : [];
  hash.update(JSON.stringify({
    v: 1,
    chain: freeRenderProviderChain(),
    photoData: data?.photoData || '',
    personDescription: data?.personDescription || '',
    tryOnConsent: data?.tryOnConsent === true,
    items,
  }));
  return `tryon:web-render:${hash.digest('hex').slice(0, 48)}`;
}

async function getCachedAnalysis(fingerprint, type) {
  try {
    const r = getRedis();
    const key = `cache:analysis:${type}:${fingerprint}`;
    const cached = await r.get(key);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch {
        return null;
      }
    }
  } catch (error) {
    logger.warn('Analysis cache read skipped', { component: 'virtual-tryon' }, error);
  }
  return null;
}

async function setCachedAnalysis(fingerprint, type, data) {
  try {
    const r = getRedis();
    const key = `cache:analysis:${type}:${fingerprint}`;
    await r.set(key, JSON.stringify(data), 'EX', CACHE_TTL);
  } catch (error) {
    logger.warn('Analysis cache write skipped', { component: 'virtual-tryon' }, error);
  }
}

// ---------------------------------------------------------------------------
// Provider setup (inline, mirrors _utils/providers.ts)
// ---------------------------------------------------------------------------

const VENICE_BASE_URL = 'https://api.venice.ai/api/v1';
const IDM_VTON_VERSION = '0513734a452173b8173e907e3a59d19a36266e55b48528559432bd21c7d7e985';

const geminiKey = process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here' ? process.env.GEMINI_API_KEY : null;
const openaiKey = process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== 'your_openai_api_key_here' ? process.env.OPENAI_API_KEY : null;
const veniceKey = process.env.VENICE_API_KEY || null;

const geminiClient = geminiKey ? new GoogleGenAI({ apiKey: geminiKey }) : null;
const openaiClient = openaiKey ? new OpenAI({ apiKey: openaiKey }) : null;
const veniceClient = veniceKey ? new OpenAI({ apiKey: veniceKey, baseURL: VENICE_BASE_URL }) : null;

// Otari (Mozilla AI) — gateway behind Sandbase, OpenAI-compatible.
const otariKey = process.env.OTARI_API_KEY || null;
const OTARI_BASE_URL = process.env.OTARI_BASE_URL || 'https://api.otari.ai/api/v1';
const otariClient = otariKey ? new OpenAI({ apiKey: otariKey, baseURL: OTARI_BASE_URL }) : null;
const otariVisionModel = process.env.VISION_OTARI_MODEL || process.env.OTARI_VISION_MODEL || process.env.OTARI_MODEL || null;
const otariChatModel = process.env.OTARI_CHAT_MODEL || process.env.OTARI_MODEL || null;
const visionAvailable = () =>
  Boolean((sandbase.client('vision') && sandbase.visionModel()) || (otariClient && otariVisionModel) || veniceClient);

// ---------------------------------------------------------------------------
// generateVisionAnalysis – Sandbase first, then Otari, Venice last
// ---------------------------------------------------------------------------

async function generateVisionAnalysis({ prompt, imageBase64, veniceModel = 'qwen3-vl-235b-a22b', apiKey = null }) {
  // apiKey is the caller's own Otari key (x-otari-key) — the call is then
  // metered and budget-capped in their workspace, so it outranks our own
  // gateways. Without it, spend ours: Sandbase first, Otari behind.
  const gateways = [];
  if (apiKey) {
    gateways.push({
      provider: 'otari',
      client: new OpenAI({ apiKey, baseURL: OTARI_BASE_URL }),
      model: otariVisionModel,
      meteredBy: 'agent-workspace',
    });
  } else {
    const sandbaseClient = sandbase.client('vision');
    if (sandbaseClient) {
      gateways.push({
        provider: 'sandbase',
        client: sandbaseClient,
        model: sandbase.visionModel(),
        meteredBy: 'onpoint-workspace',
      });
    }
    if (otariClient && otariVisionModel) {
      gateways.push({
        provider: 'otari',
        client: otariClient,
        model: otariVisionModel,
        meteredBy: 'onpoint-workspace',
      });
    }
  }

  for (const gateway of gateways) {
    try {
      const response = await gateway.client.chat.completions.create({
        model: gateway.model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: imageBase64 } },
            ],
          },
        ],
      });
      // Otari stamps the settled cost on the response; Sandbase reports
      // plain usage, so its cost is computed from the model card prices.
      const settledCost = response.usage?.cost_usd != null ? Number(response.usage.cost_usd) : null;
      return {
        text: response.choices[0]?.message?.content ?? '',
        usedProvider: `${gateway.provider}-vision`,
        model: response.model || gateway.model,
        costUsd: settledCost ?? (gateway.provider === 'sandbase' ? await sandbase.costUsd(gateway.model, response.usage) : null),
        meteredBy: gateway.meteredBy,
      };
    } catch (err) {
      logger.warn(`${gateway.provider} vision analysis failed — falling back`, { component: 'virtual-tryon' }, err);
    }
  }

  if (!veniceClient) {
    throw new Error('No vision provider available. Configure SANDBASE_API_KEY (+ model), OTARI_API_KEY (+ model) or VENICE_API_KEY.');
  }

  try {
    const response = await veniceClient.chat.completions.create({
      model: veniceModel,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'image_url',
              image_url: {
                url: imageBase64, // Venice accepts base64 data URIs
              },
            },
          ],
        },
      ],
    });
    return {
      text: response.choices[0]?.message?.content ?? '',
      usedProvider: 'venice-vision',
    };
  } catch (err) {
    logger.veniceError('vision-analysis', 'Venice vision generation failed', err);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// generateText – Sandbase first, then Otari → Gemini → Venice → OpenAI
// ---------------------------------------------------------------------------

async function generateText({ prompt, provider = 'auto', veniceModel = 'llama-3.3-70b', geminiModel = 'gemini-3.1-flash-lite-preview', openaiModel = 'gpt-4o', openaiOptions = {} }) {
  const hasVenice = !!veniceClient;
  const hasGemini = !!geminiClient;
  const hasOpenAI = !!openaiClient;
  const hasOtari = !!(otariClient && otariChatModel);
  const sandbaseClient = provider === 'auto' || provider === 'sandbase' ? sandbase.client('chat') : null;
  const hasSandbase = !!(sandbaseClient && sandbase.chatModel());

  let selected = null;
  if (provider === 'sandbase') {
    selected = hasSandbase ? 'sandbase' : null;
  } else if (provider === 'otari') {
    selected = hasOtari ? 'otari' : null;
  } else if (provider === 'venice') {
    selected = hasVenice ? 'venice' : null;
  } else if (provider === 'gemini') {
    selected = hasGemini ? 'gemini' : null;
  } else if (provider === 'openai') {
    selected = hasOpenAI ? 'openai' : null;
  } else {
    // auto: Sandbase (primary gateway) → Otari → Gemini → Venice → OpenAI
    if (hasSandbase) selected = 'sandbase';
    else if (hasOtari) selected = 'otari';
    else if (hasGemini) selected = 'gemini';
    else if (hasVenice) selected = 'venice';
    else if (hasOpenAI) selected = 'openai';
  }

  if (!selected) {
    throw new Error('No AI provider available. Configure SANDBASE_API_KEY, OTARI_API_KEY, VENICE_API_KEY, GEMINI_API_KEY or OPENAI_API_KEY.');
  }

  // Build ordered list of providers to try (selected first, then fallbacks)
  const all = ['sandbase', 'otari', 'gemini', 'venice', 'openai'];
  const available = { sandbase: hasSandbase, otari: hasOtari, venice: hasVenice, gemini: hasGemini, openai: hasOpenAI };
  const order = [selected, ...all.filter((p) => p !== selected && available[p])];

  for (const prov of order) {
    try {
      if (prov === 'sandbase') {
        const response = await sandbase.client('chat').chat.completions.create({
          model: sandbase.chatModel(),
          messages: [{ role: 'user', content: prompt }],
          ...openaiOptions,
        });
        return {
          text: response.choices[0]?.message?.content ?? '',
          usedProvider: 'sandbase',
        };
      }
      if (prov === 'otari') {
        const response = await otariClient.chat.completions.create({
          model: otariChatModel,
          messages: [{ role: 'user', content: prompt }],
          ...openaiOptions,
        });
        return {
          text: response.choices[0]?.message?.content ?? '',
          usedProvider: 'otari',
        };
      }
      if (prov === 'venice') {
        const response = await veniceClient.chat.completions.create({
          model: veniceModel,
          messages: [{ role: 'user', content: prompt }],
          ...openaiOptions,
        });
        return {
          text: response.choices[0]?.message?.content ?? '',
          usedProvider: 'venice',
        };
      }
      if (prov === 'gemini') {
        const response = await geminiClient.models.generateContent({ model: geminiModel, contents: prompt });
        return { text: response.text ?? '', usedProvider: 'gemini' };
      }
      if (prov === 'openai') {
        const response = await openaiClient.chat.completions.create({
          model: openaiModel,
          messages: [{ role: 'user', content: prompt }],
          ...openaiOptions,
        });
        return {
          text: response.choices[0]?.message?.content ?? '',
          usedProvider: 'openai',
        };
      }
    } catch (err) {
      logger.warn(`Text generation fallback`, { component: 'virtual-tryon', provider: prov }, err);
      // continue to next provider
    }
  }

  throw new Error('All AI providers failed.');
}

async function runReplicatePrediction({ version, input, timeoutMs = 120000 }) {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) {
    throw new Error('REPLICATE_API_TOKEN is not configured');
  }

  const createResponse = await fetch('https://api.replicate.com/v1/predictions', {
    method: 'POST',
    headers: {
      Authorization: `Token ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ version, input }),
  });

  if (!createResponse.ok) {
    let body = '';
    if (typeof createResponse.text === 'function') {
      body = await createResponse.text().catch(() => '');
    } else if (typeof createResponse.json === 'function') {
      const payload = await createResponse.json().catch(() => null);
      body = payload ? JSON.stringify(payload) : '';
    }
    const error = new Error(`Replicate prediction create failed: ${createResponse.status}`);
    error.code = 'REPLICATE_CREATE_FAILED';
    error.status = createResponse.status === 429 ? 429 : 502;
    error.context = {
      providerStatus: createResponse.status,
      detail: body.slice(0, 500) || null,
    };
    throw error;
  }

  let prediction = await createResponse.json();
  const startedAt = Date.now();

  while (prediction.status !== 'succeeded' && prediction.status !== 'failed' && prediction.status !== 'canceled') {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Replicate prediction timed out');
    }

    await new Promise((resolve) => setTimeout(resolve, 1500));
    const pollResponse = await fetch(prediction.urls.get, {
      headers: { Authorization: `Token ${token}` },
    });

    if (!pollResponse.ok) {
      const error = new Error(`Replicate prediction poll failed: ${pollResponse.status}`);
      error.code = 'REPLICATE_POLL_FAILED';
      error.status = pollResponse.status === 429 ? 429 : 502;
      error.context = {
        predictionId: prediction.id || null,
        providerStatus: pollResponse.status,
      };
      throw error;
    }

    prediction = await pollResponse.json();
  }

  if (prediction.status !== 'succeeded') {
    const detail = typeof prediction.error === 'string' ? prediction.error.slice(0, 500) : prediction.error ? JSON.stringify(prediction.error).slice(0, 500) : null;
    const error = new Error(`Replicate prediction ${prediction.status}${detail ? `: ${detail}` : ''}`);
    error.code = 'REPLICATE_PREDICTION_FAILED';
    error.status = 422;
    error.context = {
      predictionId: prediction.id || null,
      providerStatus: prediction.status,
      detail,
    };
    throw error;
  }

  const output = prediction.output;
  if (typeof output === 'string') return output;
  if (Array.isArray(output) && typeof output[0] === 'string') return output[0];
  throw new Error('Unexpected Replicate output format');
}

// ---------------------------------------------------------------------------
// Text-parsing helpers (ported as-is from the Next.js route)
// ---------------------------------------------------------------------------
// Text-parsing helpers for structured vision responses
// ---------------------------------------------------------------------------

function extractSection(text, startMarker, endMarker) {
  const startIdx = text.indexOf(startMarker);
  if (startIdx === -1) return [];

  const contentStart = startIdx + startMarker.length;
  const endIdx = endMarker ? text.indexOf(endMarker, contentStart) : text.length;
  const section = text.substring(contentStart, endIdx === -1 ? text.length : endIdx).trim();

  // Split into bullet points or lines
  const lines = section
    .split('\n')
    .map((line) => line.replace(/^[-•*]\s*/, '').trim())
    .filter((line) => line.length > 15 && !line.match(/^(CURRENT|BODY|FIT|STYLE|PERSONALIZATION)/));

  return lines.length > 0 ? lines : [section];
}

function extractBodyType(text) {
  const match = text.match(/Body Type:\s*([^\n]+)/i);
  if (match) {
    const type = match[1].toLowerCase().trim();
    if (type.includes('athletic')) return 'athletic';
    if (type.includes('slim')) return 'slim';
    if (type.includes('curvy')) return 'curvy';
    if (type.includes('plus')) return 'plus-size';
    return 'average';
  }
  return 'average';
}

function extractMeasurementsStructured(text) {
  const measurements = {
    shoulders: 'medium',
    chest: 'medium',
    waist: 'medium',
    hips: 'medium',
  };

  const shouldersMatch = text.match(/Shoulders:\s*(small|medium|large)/i);
  const chestMatch = text.match(/Chest:\s*(small|medium|large)/i);
  const waistMatch = text.match(/Waist:\s*(small|medium|large)/i);
  const hipsMatch = text.match(/Hips:\s*(small|medium|large)/i);

  if (shouldersMatch) measurements.shoulders = shouldersMatch[1].toLowerCase();
  if (chestMatch) measurements.chest = chestMatch[1].toLowerCase();
  if (waistMatch) measurements.waist = waistMatch[1].toLowerCase();
  if (hipsMatch) measurements.hips = hipsMatch[1].toLowerCase();

  return measurements;
}

function parseJsonObject(text) {
  const cleaned = text
    .replace(/```json\n?/g, '')
    .replace(/```\n?/g, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return null;
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

function asStringArray(value, fallback = []) {
  if (!Array.isArray(value)) return fallback;
  const items = value
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 6);
  return items.length > 0 ? items : fallback;
}

function normalizeStructuredBodyAnalysis(parsed, rawText) {
  if (!parsed || typeof parsed !== 'object') return null;

  const measurements = parsed.measurements || {};
  return {
    currentLook: asStringArray(parsed.currentLook),
    bodyType: typeof parsed.bodyType === 'string' && parsed.bodyType.trim() ? parsed.bodyType.trim().toLowerCase() : 'average',
    measurements: {
      shoulders: typeof measurements.shoulders === 'string' ? measurements.shoulders.trim().toLowerCase() : 'medium',
      chest: typeof measurements.chest === 'string' ? measurements.chest.trim().toLowerCase() : 'medium',
      waist: typeof measurements.waist === 'string' ? measurements.waist.trim().toLowerCase() : 'medium',
      hips: typeof measurements.hips === 'string' ? measurements.hips.trim().toLowerCase() : 'medium',
    },
    fitRecommendations: asStringArray(parsed.fitRecommendations, ['Use a clearer full-body photo for more precise fit recommendations.']),
    styleRecommendations: asStringArray(parsed.styleRecommendations, ['Try a well-lit full-body photo for more specific style guidance.']),
    personalization: asStringArray(parsed.personalization),
    score: typeof parsed.score === 'number' ? Math.min(10, Math.max(1, Math.round(parsed.score))) : undefined,
    confidence: typeof parsed.confidence === 'number' ? Math.min(1, Math.max(0, parsed.confidence > 1 ? parsed.confidence / 100 : parsed.confidence)) : undefined,
    rawAnalysis: rawText,
  };
}

function parseBodyAnalysisResponse(text) {
  return (
    normalizeStructuredBodyAnalysis(parseJsonObject(text), text) || {
      currentLook: extractSection(text, 'CURRENT LOOK:', 'BODY ANALYSIS:'),
      bodyType: extractBodyType(text),
      measurements: extractMeasurementsStructured(text),
      fitRecommendations: extractSection(text, 'FIT RECOMMENDATIONS:', 'STYLE RECOMMENDATIONS:'),
      styleRecommendations: extractSection(text, 'STYLE RECOMMENDATIONS:', 'PERSONALIZATION:'),
      personalization: extractSection(text, 'PERSONALIZATION:', null),
      rawAnalysis: text,
    }
  );
}

function createPhotoAnalysisFallback(error) {
  return {
    currentLook: [],
    bodyType: 'average',
    measurements: {
      shoulders: 'medium',
      chest: 'medium',
      waist: 'medium',
      hips: 'medium',
    },
    fitRecommendations: [
      'Use a clear, well-lit full-body photo for more precise fit guidance.',
      'Choose pieces with adjustable structure while the photo analysis is unavailable.',
      'Prioritize garments with visible size guidance and flexible return options.',
    ],
    styleRecommendations: [
      'Start with balanced silhouettes until OnPoint can read the uploaded photo.',
      'Use neutral base layers and add one stronger color or texture accent.',
      'Compare multiple sizes when the garment is structured or closely fitted.',
    ],
    personalization: ['Photo analysis is temporarily using a conservative fallback profile.'],
    score: 5,
    confidence: 0.35,
    provider: 'photo-analysis-fallback',
    fallbackReason: error?.message || 'vision_provider_failed',
  };
}

// ---------------------------------------------------------------------------
// Legacy parsing helpers (kept for backward compatibility)
// ---------------------------------------------------------------------------

function extractMeasurement(text, bodyPart) {
  const sizeWords = ['small', 'medium', 'large', 'extra small', 'extra large'];
  const regex = new RegExp(`${bodyPart}[:\\s]*([^\\n]*?)(?=\\n|$)`, 'i');
  const match = text.match(regex);

  if (match && match[1]) {
    const measurementValue = match[1];
    const found = sizeWords.find((size) => measurementValue.toLowerCase().includes(size));
    return found || 'medium';
  }
  return null;
}

function extractRecommendations(text) {
  const recommendations = [];
  const lines = text.split('\n');

  for (const line of lines) {
    if (line.includes('recommend') || line.includes('suggest') || line.includes('try') || line.includes('consider')) {
      const cleaned = line.replace(/^\d+\.?\s*/, '').trim();
      if (cleaned.length > 10) {
        recommendations.push(cleaned);
      }
    }
  }

  return recommendations.length > 0 ? recommendations.slice(0, 4) : [];
}

function extractStyleAdjustments(text) {
  const adjustments = [];
  const lines = text.split('\n');

  for (const line of lines) {
    if (line.includes('adjust') || line.includes('balance') || line.includes('enhance') || line.includes('flatter')) {
      const cleaned = line.replace(/^\d+\.?\s*/, '').trim();
      if (cleaned.length > 10) {
        adjustments.push(cleaned);
      }
    }
  }

  return adjustments.length > 0 ? adjustments.slice(0, 3) : [];
}

function extractStructuredStylingTips(text) {
  try {
    const cleaned = text
      .replace(/```json\n?/g, '')
      .replace(/```\n?/g, '')
      .trim();
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.text) {
      const valid = parsed.slice(0, 4).filter((item) => typeof item.text === 'string');
      return {
        textTips: valid.map((item) => item.text),
        structuredTips: valid.map((item) => ({
          text: item.text,
          action: item.action && item.action.type && item.action.label && item.action.payload ? item.action : undefined,
        })),
      };
    }
  } catch {
    // Fall back
  }

  const tips = [];
  const lines = text.split('\n');
  for (const line of lines) {
    const isTipLine = /^\d+\./.test(line) || /^[-•*]/.test(line) || /\b(tip|style|wear|pair|color|accessory|fit|flatter|enhance|complement)\b/i.test(line);
    if (isTipLine) {
      const cleaned = line
        .replace(/^\d+\.?\s*/, '')
        .replace(/^[-•*]\s*/, '')
        .trim();
      if (cleaned.length > 10 && cleaned.length < 200) {
        tips.push(cleaned);
      }
    }
  }
  if (tips.length === 0) {
    const sentences = text.split(/[.!?]+/).filter((s) => s.trim().length > 20 && s.trim().length < 150);
    tips.push(...sentences.slice(0, 4));
  }
  const textTips =
    tips.length > 0
      ? tips.slice(0, 4)
      : [
          'Layer pieces to add depth and dimension to your outfit',
          'Choose accessories that complement your personal style',
          'Ensure proper fit for comfort and confidence',
          'Consider the color harmony of your complete look',
        ];
  return { textTips, structuredTips: textTips.map((text) => ({ text })) };
}

function extractStylingTips(text) {
  return extractStructuredStylingTips(text).textTips;
}

function extractOutfitRecommendations(text) {
  const recommendations = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length && recommendations.length < 5; i++) {
    const line = lines[i];
    if (line && (line.includes('recommend') || line.includes('suggest') || line.includes('add') || line.includes('try'))) {
      const cleaned = line.replace(/^\d+\.?\s*/, '').trim();
      if (cleaned.length > 10) {
        recommendations.push({
          item: cleaned,
          reason: 'Based on style analysis',
          priority: recommendations.length + 1,
        });
      }
    }
  }
  return recommendations.length > 0
    ? recommendations
    : [
        {
          item: 'Consider color coordination',
          reason: 'Enhances overall look',
          priority: 1,
        },
        {
          item: 'Add complementary accessories',
          reason: 'Completes the outfit',
          priority: 2,
        },
        {
          item: 'Pay attention to fit and proportions',
          reason: 'Ensures flattering silhouette',
          priority: 3,
        },
      ];
}

function parseVirtualTryOnResponse(aiResponse, type, originalData) {
  if (type === 'body-analysis') {
    const bodyTypeMatch = aiResponse.match(/body type[:\s]*(\w+)/i);
    const bodyType = bodyTypeMatch ? bodyTypeMatch[1] : 'average';
    const measurements = {
      shoulders: extractMeasurement(aiResponse, 'shoulders') || 'medium',
      chest: extractMeasurement(aiResponse, 'chest') || 'medium',
      waist: extractMeasurement(aiResponse, 'waist') || 'medium',
      hips: extractMeasurement(aiResponse, 'hips') || 'medium',
    };
    const fitRecommendations = extractRecommendations(aiResponse);
    const styleAdjustments = extractStyleAdjustments(aiResponse);
    return {
      bodyType,
      measurements,
      fitRecommendations,
      styleAdjustments,
      analysis: aiResponse,
    };
  } else if (type === 'outfit-fit' || type === 'enhancement') {
    const stylingTips = extractStylingTips(aiResponse);
    const recommendations = extractOutfitRecommendations(aiResponse);
    return {
      stylingTips,
      recommendations,
      analysis: aiResponse,
      enhancedOutfit: (originalData && originalData.items) || [],
    };
  }
  return { analysis: aiResponse };
}

async function buildGeneratedOutfitImageResponse({ data, provider, tier = 'paid' }) {
  const startedAt = Date.now();
  let fallbackReason = null;
  let errorClass = null;
  const personDescription = (data && data.personDescription) || '';
  const humanImage = data && data.photoData;
  const garmentImage = data && data.items && data.items[0] ? data.items[0].imageUrl || data.items[0].productSrc || data.items[0].cover : null;
  const outfitDescription = data && data.items ? data.items.map((item) => `${item.name}: ${item.description || ''}`).join(', ') : '';

  // tier: 'paid' (agent) → YouCam Apparel VTO first when configured (hackathon
  //                         provider; generative, garment-conditioned), then
  //                         Replicate IDM-VTON (~$0.024), then Venice fallback
  //       'free' (web)   → Venice SD35 first (cheaper, ~$0.015, not garment-conditioned)
  const useReplicateFirst = tier === 'paid';

  if (useReplicateFirst && humanImage && garmentImage && youcamVto.isConfigured()) {
    try {
      const youcam = await youcamVto.tryOn({
        personImage: humanImage,
        garmentImage,
        // Prefer a caller-inferred category (from listing title/tags/kit);
        // 'auto' lets YouCam classify the garment itself.
        garmentCategory: (data && data.garmentCategory) || 'auto',
      });
      const generatedImage = youcam.renderUrl;

      let structuredTips = [];
      let stylingTips = [
        'Compare the rendered garment against your original pose to judge proportion and fit.',
        'Check the shoulder and waist alignment first; those areas reveal the most about fit.',
        'Use the generated image as direction, then verify fabric and sizing on the product page.',
      ];

      if (personDescription) {
        const tipsResponse = await generateText({
          prompt: `Styling tips for this image-conditioned virtual try-on: ${personDescription} wearing ${outfitDescription}. Return JSON: [{"text": "...", "action": {...}}]`,
          provider,
          geminiModel: 'gemini-3.1-flash-lite-preview',
          openaiModel: 'gpt-4o',
        });
        const parsed = extractStructuredStylingTips(tipsResponse.text || '');
        stylingTips = parsed.textTips;
        structuredTips = parsed.structuredTips;
      }

      const result = {
        generatedImage,
        enhancedOutfit: (data && data.items) || [],
        stylingTips,
        structuredTips,
        provider: 'youcam-cloth-v4',
        imageConditioned: true,
        fallbackReason: null,
        latencyMs: Date.now() - startedAt,
        errorClass: null,
        youcamTaskId: youcam.taskId,
      };
      logger.info('Virtual try-on provider outcome', {
        component: 'virtual-tryon',
        action: 'generate-outfit-image',
        provider: result.provider,
        imageConditioned: result.imageConditioned,
        fallbackReason: result.fallbackReason,
        latencyMs: result.latencyMs,
        errorClass: result.errorClass,
      });
      return result;
    } catch (error) {
      fallbackReason = 'youcam_unavailable';
      errorClass = error?.name || 'YouCamError';
      logger.warn('YouCam Apparel VTO failed, falling back to Replicate IDM-VTON', {
        component: 'virtual-tryon',
        error: error.message,
        errorClass,
        youcamErrorCode: error?.youcamErrorCode || null,
        taskId: error?.taskId || null,
      });
    }
  }

  if (useReplicateFirst && humanImage && garmentImage && process.env.REPLICATE_API_TOKEN) {
    try {
      const generatedImage = await runReplicatePrediction({
        version: IDM_VTON_VERSION,
        input: {
          garm_img: garmentImage,
          human_img: humanImage,
          garment_des: outfitDescription || 'fashion garment',
        },
      });

      let structuredTips = [];
      let stylingTips = [
        'Compare the rendered garment against your original pose to judge proportion and fit.',
        'Check the shoulder and waist alignment first; those areas reveal the most about fit.',
        'Use the generated image as direction, then verify fabric and sizing on the product page.',
      ];

      if (personDescription) {
        const tipsResponse = await generateText({
          prompt: `Styling tips for this image-conditioned virtual try-on: ${personDescription} wearing ${outfitDescription}. Return JSON: [{"text": "...", "action": {...}}]`,
          provider,
          geminiModel: 'gemini-3.1-flash-lite-preview',
          openaiModel: 'gpt-4o',
        });
        const parsed = extractStructuredStylingTips(tipsResponse.text || '');
        stylingTips = parsed.textTips;
        structuredTips = parsed.structuredTips;
      }

      const result = {
        generatedImage,
        enhancedOutfit: (data && data.items) || [],
        stylingTips,
        structuredTips,
        provider: 'replicate-idm-vton',
        imageConditioned: true,
        // Preserve an earlier fallbackReason (e.g. 'youcam_unavailable'):
        // Replicate winning the fallback still records why we fell back.
        fallbackReason,
        latencyMs: Date.now() - startedAt,
        errorClass: null,
      };
      logger.info('Virtual try-on provider outcome', {
        component: 'virtual-tryon',
        action: 'generate-outfit-image',
        provider: result.provider,
        imageConditioned: result.imageConditioned,
        fallbackReason: result.fallbackReason,
        latencyMs: result.latencyMs,
        errorClass: result.errorClass,
      });
      return result;
    } catch (error) {
      fallbackReason = 'replicate_unavailable';
      errorClass = error?.name || 'ReplicateError';
      logger.warn('Replicate IDM-VTON failed, falling back to Venice image generation', {
        component: 'virtual-tryon',
        error: error.message,
        errorClass,
      });
    }
  } else if (useReplicateFirst) {
    // Paid tier but Replicate couldn't run (no token or missing inputs)
    fallbackReason = !process.env.REPLICATE_API_TOKEN ? 'replicate_not_configured' : !humanImage ? 'missing_person_image' : !garmentImage ? 'missing_garment_image' : 'missing_conditioning_input';
  }

  // Gemini image-edit stage — generative and garment-conditioned like
  // Replicate, sits between Replicate and the Venice text-to-image fallback.
  const geminiKeyConfigured = process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here';
  if (useReplicateFirst && humanImage && garmentImage && geminiKeyConfigured) {
    try {
      const garmentImages = (data && data.items ? data.items : [])
        .map((item) => item.imageUrl || item.productSrc || item.cover)
        .filter(Boolean)
        .slice(0, 2);
      const gemini = await runGeminiTryOn({
        humanImage,
        garmentImages,
        garmentDescription: outfitDescription || 'fashion garment',
      });
      const generatedImage = gemini.generatedImage;

      let structuredTips = [];
      let stylingTips = [
        'Compare the rendered garment against your original pose to judge proportion and fit.',
        'Check the shoulder and waist alignment first; those areas reveal the most about fit.',
        'Use the generated image as direction, then verify fabric and sizing on the product page.',
      ];

      if (personDescription) {
        const tipsResponse = await generateText({
          prompt: `Styling tips for this image-conditioned virtual try-on: ${personDescription} wearing ${outfitDescription}. Return JSON: [{"text": "...", "action": {...}}]`,
          provider,
          geminiModel: 'gemini-3.1-flash-lite-preview',
          openaiModel: 'gpt-4o',
        });
        const parsed = extractStructuredStylingTips(tipsResponse.text || '');
        stylingTips = parsed.textTips;
        structuredTips = parsed.structuredTips;
      }

      const result = {
        generatedImage,
        enhancedOutfit: (data && data.items) || [],
        stylingTips,
        structuredTips,
        provider: 'gemini-image',
        imageConditioned: true,
        fallbackReason,
        latencyMs: Date.now() - startedAt,
        errorClass: null,
      };
      logger.info('Virtual try-on provider outcome', {
        component: 'virtual-tryon',
        action: 'generate-outfit-image',
        provider: result.provider,
        imageConditioned: result.imageConditioned,
        fallbackReason: result.fallbackReason,
        latencyMs: result.latencyMs,
        errorClass: result.errorClass,
      });
      return result;
    } catch (error) {
      fallbackReason = 'gemini_unavailable';
      errorClass = error?.name || 'GeminiTryOnError';
      logger.warn('Gemini image try-on failed, falling back to Venice image generation', {
        component: 'virtual-tryon',
        error: error.message,
        errorClass,
        geminiErrorCode: error?.code || null,
      });
    }
  }
  // Free/consumer tier: Clothsy is the additive image-conditioned provider.
  // It only runs when the shopper explicitly confirmed adult-photo consent;
  // otherwise we preserve the existing non-conditioned Venice/Neon path rather
  // than sending the photo to a garment try-on provider without consent.
  const useClothsyFirst = tier === 'free';
  if (useClothsyFirst && clothsyTryon.isConfigured()) {
    if (!humanImage || !garmentImage) {
      fallbackReason = 'missing_conditioning_input';
    } else if (data?.tryOnConsent !== true) {
      fallbackReason = 'clothsy_consent_required';
    } else {
      try {
        const clothsy = await clothsyTryon.tryOn({
          personImage: humanImage,
          garmentImage,
          title: data?.items?.[0]?.name || outfitDescription || 'fashion garment',
          consent: true,
        });

        let structuredTips = [];
        let stylingTips = [
          'Compare the rendered garment against your original pose to judge proportion and fit.',
          'Check the shoulder and waist alignment first; those areas reveal the most about fit.',
          'Use the generated image as direction, then verify fabric and sizing on the product page.',
        ];

        if (personDescription) {
          try {
            const tipsResponse = await generateText({
              prompt: `Styling tips for this image-conditioned virtual try-on: ${personDescription} wearing ${outfitDescription}. Return JSON: [{"text": "...", "action": {...}}]`,
              provider,
              geminiModel: 'gemini-3.1-flash-lite-preview',
              openaiModel: 'gpt-4o',
            });
            const parsed = extractStructuredStylingTips(tipsResponse.text || '');
            stylingTips = parsed.textTips;
            structuredTips = parsed.structuredTips;
          } catch {
            logger.warn('Using default tips for completed Clothsy render', {
              component: 'virtual-tryon',
              clothsyTryonId: clothsy.tryonId,
            });
          }
        }

        const result = {
          generatedImage: clothsy.renderUrl,
          enhancedOutfit: (data && data.items) || [],
          stylingTips,
          structuredTips,
          provider: 'clothsy-ai',
          imageConditioned: true,
          fallbackReason: null,
          latencyMs: Date.now() - startedAt,
          errorClass: null,
          clothsyTryonId: clothsy.tryonId,
        };
        logger.info('Virtual try-on provider outcome', {
          component: 'virtual-tryon',
          action: 'generate-outfit-image',
          provider: result.provider,
          imageConditioned: result.imageConditioned,
          fallbackReason: result.fallbackReason,
          latencyMs: result.latencyMs,
          errorClass: result.errorClass,
        });
        return result;
      } catch (error) {
        fallbackReason = 'clothsy_unavailable';
        errorClass = error?.name || 'ClothsyTryOnError';
        logger.warn('Clothsy try-on failed, falling back to the existing render path', {
          component: 'virtual-tryon',
          error: error.message,
          errorClass,
          clothsyErrorCode: error?.code || null,
          clothsyTryonId: error?.context?.tryonId || null,
        });
      }
    }
  }

  // Free tier without Clothsy keeps the historical Venice-first posture.
  if (!useReplicateFirst && !fallbackReason) {
    fallbackReason = 'free_tier_venice_first';
  }

  // Generative tail, second-to-last: Neon AI Gateway image generation via the
  // Responses API. Non-streamed calls always lose to the gateway's ~640KB
  // response cap (upstream only allows >=1024px outputs), so the image must
  // stream back chunked — stream:true + partial_images.
  const neonBase = process.env.NEON_AI_BASE_URL;
  const neonKey = process.env.NEON_AI_API_KEY;
  if (neonBase && neonKey) {
    try {
      const responsesBase = neonBase.replace(/\/v1\/?$/, '');
      const r = await fetch(`${responsesBase}/openai/v1/responses`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${neonKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: process.env.NEON_IMAGE_MODEL || 'gpt-5-mini',
          input: `Create a high-quality fashion photograph. ${personDescription ? `Person: ${personDescription}. ` : ''}Wearing: ${outfitDescription}. Full-body portrait, professional photography.`,
          stream: true,
          tools: [{ type: 'image_generation', partial_images: 1 }],
        }),
        signal: AbortSignal.timeout(180_000),
      });
      if (!r.ok) throw new Error(`Neon gateway error: ${r.status}`);

      const text = await r.text();
      const findB64 = (o) => {
        if (typeof o === 'string' && o.length > 100_000) return o;
        if (o && typeof o === 'object') {
          for (const v of Object.values(o)) { const f = findB64(v); if (f) return f; }
        }
        return null;
      };
      let imageB64 = null;
      for (const line of text.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        try { imageB64 = imageB64 || findB64(JSON.parse(line.slice(6))); } catch { /* [DONE] or partial JSON */ }
      }
      if (!imageB64) throw new Error('Neon image stream produced no image');

      let neonTips = [];
      let neonStructured = [];
      if (personDescription) {
        const tipsResponse = await generateText({
          prompt: `Styling tips for: ${personDescription} wearing ${outfitDescription}. Return JSON: [{"text": "...", "action": {...}}]`,
          provider,
          geminiModel: 'gemini-3.1-flash-lite-preview',
          openaiModel: 'gpt-4o',
        });
        const parsed = extractStructuredStylingTips(tipsResponse.text || '');
        neonTips = parsed.textTips;
        neonStructured = parsed.structuredTips;
      }

      const result = {
        generatedImage: imageB64,
        enhancedOutfit: (data && data.items) || [],
        stylingTips: neonTips.length ? neonTips : ['Layer up', 'Accessorize', 'Check fit', 'Color harmony'],
        structuredTips: neonStructured,
        provider: 'neon-image',
        imageConditioned: false,
        fallbackReason,
        latencyMs: Date.now() - startedAt,
        errorClass,
      };
      logger.info('Virtual try-on provider outcome', {
        component: 'virtual-tryon',
        action: 'generate-outfit-image',
        provider: result.provider,
        imageConditioned: result.imageConditioned,
        fallbackReason: result.fallbackReason,
        latencyMs: result.latencyMs,
        errorClass: result.errorClass,
      });
      return result;
    } catch (error) {
      if (!fallbackReason) fallbackReason = 'neon_unavailable';
      errorClass = error?.name || 'NeonImageError';
      logger.warn('Neon image try-on failed, falling back to Venice image generation', {
        component: 'virtual-tryon',
        error: error.message,
        errorClass,
      });
    }
  }

  const veniceApiKey = process.env.VENICE_API_KEY;
  if (!veniceApiKey) {
    const error = new Error('Venice API key not configured');
    error.status = 500;
    error.fallbackReason = fallbackReason || 'venice_not_configured';
    error.errorClass = 'ConfigurationError';
    error.latencyMs = Date.now() - startedAt;
    throw error;
  }

  const veniceResponse = await fetch('https://api.venice.ai/api/v1/image/generate', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${veniceApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'venice-sd35',
      prompt: `Create a high-quality fashion photograph. ${personDescription ? `Person: ${personDescription}. ` : ''}Wearing: ${outfitDescription}. Full-body portrait, professional photography.`,
      width: 512,
      height: 768,
      format: 'webp',
    }),
  });

  if (!veniceResponse.ok) {
    throw new Error(`Venice API error: ${veniceResponse.status}`);
  }
  const veniceData = await veniceResponse.json();

  let personalizedTips = [];
  let structuredTips = [];
  if (personDescription) {
    const tipsResponse = await generateText({
      prompt: `Styling tips for: ${personDescription} wearing ${outfitDescription}. Return JSON: [{"text": "...", "action": {...}}]`,
      provider,
      geminiModel: 'gemini-3.1-flash-lite-preview',
      openaiModel: 'gpt-4o',
    });
    const parsed = extractStructuredStylingTips(tipsResponse.text || '');
    personalizedTips = parsed.textTips;
    structuredTips = parsed.structuredTips;
  }

  const result = {
    generatedImage: veniceData.images[0],
    enhancedOutfit: (data && data.items) || [],
    stylingTips: personalizedTips.length ? personalizedTips : ['Layer up', 'Accessorize', 'Check fit', 'Color harmony'],
    structuredTips,
    provider: 'venice-image',
    imageConditioned: false,
    fallbackReason,
    latencyMs: Date.now() - startedAt,
    errorClass,
  };
  logger.info('Virtual try-on provider outcome', {
    component: 'virtual-tryon',
    action: 'generate-outfit-image',
    provider: result.provider,
    imageConditioned: result.imageConditioned,
    fallbackReason: result.fallbackReason,
    latencyMs: result.latencyMs,
    errorClass: result.errorClass,
  });
  return result;
}

// ---------------------------------------------------------------------------
// POST /
// ---------------------------------------------------------------------------

router.post('/', async (req, res) => {
  try {
    const { type, data, provider = 'auto', model, stylePreferences } = req.body;

    if (!type) {
      return res.status(400).json({ error: 'Analysis type is required' });
    }

    const prefContext = stylePreferences
      ? `\n\nUSER PREFERENCES TO CONSIDER:
- Favored Aesthetics: ${stylePreferences.styleAesthetics?.join(', ') || 'Not specified'}
- Budget Level: ${stylePreferences.budgetTier || 'Not specified'}
- Self-identified Body Type: ${stylePreferences.bodyType || 'Not specified'}
Tailor your recommendations and analysis to align with these personal preferences.`
      : '';

    // -- analyze-person (Venice vision API for photo analysis) --
    if (type === 'analyze-person' && data && data.photoData) {
      if (!visionAvailable()) {
        return res.status(500).json({ error: 'Vision provider required — configure SANDBASE_API_KEY (+ model), OTARI_API_KEY (+ model) or VENICE_API_KEY' });
      }

      const prompt = `Analyze this person's appearance for fashion styling. Be SPECIFIC about what you see:

WHAT THEY'RE WEARING NOW:
- Describe each clothing item in detail (color, style, fit, condition)
- Note any accessories, shoes, or styling details

PHYSICAL FEATURES:
- Body type and build (be specific, not generic)
- Height estimate and proportions
- Skin tone (warm/cool/neutral undertones, specific shade)
- Hair (color, length, texture, style)
- Face shape and features that affect styling

STYLE ASSESSMENT:
- Current style category (e.g., casual, preppy, streetwear, minimalist)
- What's working in their current look
- What could be improved

PERSONALIZED STYLING NOTES:
- Best colors for their specific skin tone and hair
- Ideal silhouettes for their body type
- Style recommendations that match their vibe${prefContext}

Be detailed and specific. This will be used to generate highly personalized outfit recommendations.`;

      // Cache check: same photo → skip Venice API
      const fingerprint = photoFingerprint(data.photoData);
      const cached = await getCachedAnalysis(fingerprint, 'analyze-person');
      if (cached) {
        return res.json({ ...cached, cached: true });
      }

      try {
        const { text } = await generateVisionAnalysis({
          prompt,
          imageBase64: data.photoData,
        });
        const result = { description: text, type: 'analyze-person' };
        await setCachedAnalysis(fingerprint, 'analyze-person', result);
        return res.json(result);
      } catch (error) {
        logger.tryonError('analyze-person', 'Photo analysis failed', error, {
          fileName: data?.fileName,
        });
        return res.status(500).json({ error: 'Failed to analyze person from photo' });
      }
    }

    // -- body-analysis with photo (Venice vision API) --
    if (type === 'body-analysis' && data && data.photoData) {
      if (!visionAvailable()) {
        return res.status(500).json({ error: 'Vision provider required — configure SANDBASE_API_KEY (+ model), OTARI_API_KEY (+ model) or VENICE_API_KEY' });
      }

      const prompt = `You are an expert fashion stylist analyzing this photo.

Return ONLY valid JSON. Do not include markdown, comments, or prose outside the JSON.

Schema:
{
  "currentLook": ["specific clothing item, color, fit, styling detail"],
  "bodyType": "athletic|slim|average|curvy|plus-size",
  "measurements": {
    "shoulders": "small|medium|large",
    "chest": "small|medium|large",
    "waist": "small|medium|large",
    "hips": "small|medium|large"
  },
  "fitRecommendations": ["3-4 specific fit, sizing, or tailoring recommendations"],
  "styleRecommendations": ["3-4 specific color, silhouette, styling, or avoid recommendations"],
  "personalization": ["2-3 highly specific tips referencing this actual photo"],
  "score": 1-10,
  "confidence": 0-1
}

Be specific and actionable. Reference what you actually see.${prefContext}`;

      // Cache check: same photo + same analysis type = skip Venice API
      const fingerprint = photoFingerprint(data.photoData);
      const cached = await getCachedAnalysis(fingerprint, 'body-analysis');
      if (cached) {
        return res.json({
          ...cached,
          provider: 'venice-vision',
          type,
          cached: true,
        });
      }

      try {
        const { text, usedProvider } = await generateVisionAnalysis({
          prompt,
          imageBase64: data.photoData,
        });

        // Prefer strict JSON, fall back to section parsing for provider drift.
        const sections = parseBodyAnalysisResponse(text);

        await setCachedAnalysis(fingerprint, 'body-analysis', sections);

        return res.json({
          ...sections,
          provider: usedProvider,
          type,
          rawAnalysis: text,
        });
      } catch (error) {
        logger.tryonError('body-analysis', 'Body analysis from photo failed', error, {
          fileName: data?.fileName,
        });
        return res.json({
          ...createPhotoAnalysisFallback(error),
          type,
        });
      }
    }

    // -- outfit-fit with photo (Venice vision API) --
    if (type === 'outfit-fit' && data && data.photoData) {
      if (!visionAvailable()) {
        return res.status(500).json({ error: 'Vision provider required — configure SANDBASE_API_KEY (+ model), OTARI_API_KEY (+ model) or VENICE_API_KEY' });
      }

      const outfitDescription = data.items ? data.items.map((item) => `${item.name}: ${item.description || item.type || ''}`).join(', ') : '';

      const prompt = `You are a personal stylist. Look at this person in the photo and analyze how these outfit items would work for them: ${outfitDescription}

WHAT YOU SEE IN THE PHOTO:
- Describe their current outfit, body type, coloring, and style

OUTFIT ANALYSIS:
- How would each proposed item fit their specific body type?
- Which colors would complement their actual skin tone and hair color?
- Does the style match their vibe or would it be a departure?
- What specific adjustments would make these items work better for them?

PERSONALIZED STYLING:
- Specific tips for wearing these items based on their proportions
- Accessories that would complete the look for their style
- Colors from the outfit that work best with their coloring
- Any items that might not work and why${prefContext}

Be SPECIFIC. Reference what you see in the photo. Give actionable, personalized advice.`;

      try {
        const { text, usedProvider } = await generateVisionAnalysis({
          prompt,
          imageBase64: data.photoData,
        });
        const analysisData = parseVirtualTryOnResponse(text, 'outfit-fit', data);
        return res.json({ ...analysisData, provider: usedProvider, type });
      } catch (error) {
        logger.tryonError('outfit-analysis', 'Outfit fit analysis failed', error);
        return res.status(500).json({ error: 'Failed to analyze outfit fit' });
      }
    }

    // -- generate-outfit-image (Clothsy first when configured/consented; existing Neon/Venice path preserved) --
    if (type === 'generate-outfit-image') {
      const renderCacheKey = freeRenderCacheKey(data);
      const cachedRender = await cacheGet(renderCacheKey);
      if (cachedRender?.generatedImage) {
        logFunnelEvent(null, {
          eventType: 'tryon_complete',
          source: 'web',
          tier: 'free',
          curatorSlug: data?.curatorSlug || null,
          listingId: data?.listingId || null,
          provider: cachedRender.provider || 'cache',
          visitorHash: hashVisitor(req.ip, req.headers['user-agent']),
          metadata: {
            imageConditioned: cachedRender.imageConditioned,
            cached: true,
            shareId: sanitizeShareId(data?.shareId),
            lookSlug: sanitizeLookSlug(data?.lookSlug),
          },
          clientIp: req.ip,
        });
        return res.json({ ...cachedRender, type, cached: true });
      }

      const result = await buildGeneratedOutfitImageResponse({
        data,
        provider,
        tier: 'free',
      });
      if (result?.generatedImage) {
        await cacheSet(renderCacheKey, result, FREE_RENDER_CACHE_TTL_MS);
      }
      // Log funnel event: tryon_complete (free, web)
      logFunnelEvent(null, {
        eventType: 'tryon_complete',
        source: 'web',
        tier: 'free',
        curatorSlug: data?.curatorSlug || null,
        listingId: data?.listingId || null,
        provider: result.provider,
        visitorHash: hashVisitor(req.ip, req.headers['user-agent']),
        metadata: {
          imageConditioned: result.imageConditioned,
          // Look-share attribution (optional, client-supplied, sanitized)
          shareId: sanitizeShareId(data?.shareId),
          lookSlug: sanitizeLookSlug(data?.lookSlug),
        },
        clientIp: req.ip,
      });
      return res.json({ ...result, type });
    }

    // -- text-based analysis types --
    let enhancedPrompt = '';
    if (type === 'body-analysis') {
      enhancedPrompt = `As a fashion fit specialist, analyze this body profile: "${(data && data.description) || 'Standard body measurements'}". Keep it practical and focused on measurements and fit.`;
    } else if (type === 'outfit-fit') {
      enhancedPrompt = `As a fashion stylist, analyze how these outfit items would work together: "${data && data.items ? data.items.map((item) => `${item.name}: ${item.description || item.type || ''}`).join(', ') : ''}". Provide actionable styling advice.`;
    } else if (type === 'enhancement') {
      enhancedPrompt = `As a virtual styling consultant, enhance this outfit combination: "${data && data.items ? data.items.map((item) => `${item.name}: ${item.description || ''}`).join(', ') : ''}".`;
    } else {
      enhancedPrompt = `As a fashion consultant, provide analysis for: ${type}`;
    }

    const modelChoice = model;
    const { text, usedProvider } = await generateText({
      prompt: enhancedPrompt,
      provider,
      geminiModel: modelChoice === 'pro' ? 'gemini-3.1-pro' : 'gemini-3.1-flash-lite-preview',
      openaiModel: modelChoice === 'pro' ? 'gpt-4o' : 'gpt-4o-mini',
    });

    const analysisData = parseVirtualTryOnResponse(text || '', type, data);
    return res.json({ ...analysisData, provider: usedProvider, type });
  } catch (error) {
    const requestType = req.body?.type || 'unknown';
    logger.tryonError(requestType, 'Virtual try-on request failed', error);
    return res.status(error.status || 500).json({
      error: error.message || 'Failed to process virtual try-on',
      details: error.stack && process.env.NODE_ENV === 'development' ? error.stack : undefined,
    });
  }
});

module.exports = router;
// Shared engine — consumed by the x402-paid agent try-on route
// (routes/agent-tryon.js) so both surfaces run the same pipeline.
module.exports.engine = {
  buildGeneratedOutfitImageResponse,
  generateVisionAnalysis,
  parseBodyAnalysisResponse,
  // Exposed for the Prava agent-checkout flow (ADR 0017) so a UCP fashion
  // merchant product image can be tried on a person photo without a curator
  // listing or x402 payment — the "try-on-before-agent-buys" demo leg.
  runReplicatePrediction,
  IDM_VTON_VERSION,
  youcamVto,
  clothsyTryon,
};
module.exports.__test = {
  parseJsonObject,
  normalizeStructuredBodyAnalysis,
  parseBodyAnalysisResponse,
  parseVirtualTryOnResponse,
  buildGeneratedOutfitImageResponse,
  freeRenderCacheKey,
};

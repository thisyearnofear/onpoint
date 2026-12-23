import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import express from 'express';
import supertest from 'supertest';

const require = createRequire(import.meta.url);

const savedRedisUrl = process.env.REDIS_URL;
const savedDbUrl = process.env.NEON_DATABASE_URL;
const savedLinqMock = process.env.LINQ_MOCK;
const savedMindcaseKey = process.env.MINDCASE_API_KEY;
delete process.env.REDIS_URL;
delete process.env.NEON_DATABASE_URL;
delete process.env.MINDCASE_API_KEY;
process.env.LINQ_MOCK = '1';
afterAll(() => {
  for (const [k, v] of [['REDIS_URL', savedRedisUrl], ['NEON_DATABASE_URL', savedDbUrl], ['LINQ_MOCK', savedLinqMock], ['MINDCASE_API_KEY', savedMindcaseKey]]) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const judge = require('../lib/runway/judge');
const photo = require('../lib/runway/photo');
const fix = require('../lib/runway/fix');
const mindcaseDaily = require('../lib/runway/mindcase-daily');
const router = require('./runway-api');
const engine = require('../lib/runway/engine');

const origJudge = judge.judgeOutfit;
const origNormalise = photo.normaliseDataUrl;
const origFix = fix.findFix;
const origGetProduct = mindcaseDaily.getProductById;

const OK_VERDICT = {
  ok: true,
  scores: { theme: 8, cohesion: 7, styling: 6 },
  total: 7.0,
  verdict: 'Sharp. Finally, intent.',
  fixHint: 'a long wool coat',
  fixTags: ['formal'],
  provider: 'venice',
  model: 'm',
};

const PID = crypto.randomUUID();
const PID2 = crypto.randomUUID();
const IMG = 'data:image/jpeg;base64,AAAA';

describe('runway web api', () => {
  let request;
  beforeAll(() => {
    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use('/api/runway', router);
    request = supertest(app);
  });
  afterEach(() => {
    judge.judgeOutfit = origJudge;
    photo.normaliseDataUrl = origNormalise;
    fix.findFix = origFix;
    mindcaseDaily.getProductById = origGetProduct;
  });

  it('GET /today returns theme, judges and the line number', async () => {
    const res = await request.get('/api/runway/today');
    expect(res.headers['cache-control']).toContain('max-age=300');
    expect(res.status).toBe(200);
    expect(res.body.theme.id).toBeTruthy();
    expect(res.body.judges.map((j) => j.key)).toEqual(['miranda', 'edina', 'shaft']);
    expect(res.body.phoneNumber).toMatch(/^\+/);
    expect(res.body.trend).toMatchObject({ source: 'fixture', dataMode: 'fixture' });
    expect(res.body.products).toEqual([]);
  });

  it('POST /rounds validates playerId is a UUID v4', async () => {
    expect((await request.post('/api/runway/rounds').send({ playerId: 'nope' })).status).toBe(400);
    expect((await request.post('/api/runway/rounds').send({})).status).toBe(400);
  });

  it('POST /landing accepts a valid web player id and rejects malformed ids', async () => {
    const ok = await request.post('/api/runway/landing').send({
      playerId: crypto.randomUUID(),
      acquisition: { source: 'tiktok', campaign: 'breakthefeed', creative: 'pilot-a' },
    });
    expect(ok.status).toBe(204);
    expect((await request.post('/api/runway/landing').send({ playerId: 'nope' })).status).toBe(400);
    expect((await request.post('/api/runway/landing').send({})).status).toBe(400);
  });

  it('POST /rounds starts a round and POST photo judges it', async () => {
    judge.judgeOutfit = async () => ({ ...OK_VERDICT });
    photo.normaliseDataUrl = async (u) => u;
    fix.findFix = async () => ({ kind: 'look', title: 'Night Edit', imageUrl: null, url: 'https://web/look/n?sid=abc123&utm_source=direct', shareId: 'abc123' });

    const start = await request.post('/api/runway/rounds').send({ playerId: PID, judge: 'edina', themeId: 'villain-era' });
    expect(start.status).toBe(201);
    expect(start.body.theme.id).toBe('villain-era');
    expect(start.body.persona.key).toBe('edina');
    expect(start.body.messages).toHaveLength(2);
    expect(start.body.deadline).toBeGreaterThan(Date.now());
    expect(start.body.trend).toBeNull();

    const roundId = start.body.roundId;
    // wrong player / wrong round → 409
    expect((await request.post(`/api/runway/rounds/${roundId}/photo`).send({ playerId: PID2, photoData: IMG })).status).toBe(409);
    expect((await request.post('/api/runway/rounds/ffffffffffff/photo').send({ playerId: PID, photoData: IMG })).status).toBe(409);

    const judged = await request.post(`/api/runway/rounds/${roundId}/photo`).send({ playerId: PID, photoData: IMG });
    expect(judged.status).toBe(200);
    expect(judged.body.status).toBe('ok');
    expect(judged.body.result.total).toBe(7.0);
    expect(judged.body.fix.url).toContain('utm_source=direct');

    const result = await request.get(`/api/runway/results/${roundId}`);
    expect(result.headers['cache-control']).toContain('max-age=3600');
    expect(result.status).toBe(200);
    expect(result.body.total).toBe(7.0);
    expect(result.body.themeName).toBe('Villain Era');
    // no chat id leakage
    expect(JSON.stringify(result.body)).not.toContain('web:');
    expect(JSON.stringify(result.body)).not.toContain(PID);
  });

  it('refused photo returns 200 with persona message and keeps the round awaiting', async () => {
    judge.judgeOutfit = async () => ({ ok: false, reason: 'refused' });
    photo.normaliseDataUrl = async (u) => u;
    fix.findFix = async () => null;
    const start = await request.post('/api/runway/rounds').send({ playerId: PID2 });
    expect(start.body.trend).toMatchObject({ source: 'fixture', dataMode: 'fixture' });
    const res = await request.post(`/api/runway/rounds/${start.body.roundId}/photo`).send({ playerId: PID2, photoData: IMG });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('refused');
    expect(res.body.messages[0]).toBeTruthy();
    // same round can be retried
    expect((await request.post(`/api/runway/rounds/${start.body.roundId}/photo`).send({ playerId: PID2, photoData: IMG })).status).toBe(200);
  });

  it('GET /results 404s for unknown and malformed ids', async () => {
    expect((await request.get('/api/runway/results/abcdef012345')).status).toBe(404);
    expect((await request.get('/api/runway/results/nope')).status).toBe(404);
  });

  it('POST /rounds/:roundId/share records a share and 204s', async () => {
    const state = require('../lib/runway/state');
    const roundId = 'deadbeefcafe';
    await state.saveResult(roundId, {
      roundId, themeId: 'villain-era', themeName: 'Villain Era', persona: 'miranda',
      scores: { theme: 8, cohesion: 7, styling: 6 }, total: 7.0, verdict: 'Sharp.',
      fixHint: null, fix: null, late: false, provider: 'venice', createdAt: Date.now(),
    });
    expect((await request.post(`/api/runway/rounds/${roundId}/share`).send({ channel: 'Instagram', playerId: PID })).status).toBe(204);
    expect((await request.post(`/api/runway/rounds/${roundId}/share`).send({ channel: 'twitter' })).status).toBe(204);
    expect((await request.post(`/api/runway/rounds/${roundId}/share`).send({})).status).toBe(204);
    // unknown / malformed round ids → 404
    expect((await request.post('/api/runway/rounds/abcdef012345/share').send({})).status).toBe(404);
    expect((await request.post('/api/runway/rounds/nope/share').send({})).status).toBe(404);
  });

  it('GET /products/:productId/click redirects only to a cached product', async () => {
    mindcaseDaily.getProductById = async (id) => id === '0123456789ab'
      ? { id, productUrl: 'https://shop.example.com/products/travel-set', merchant: 'Example Shop', query: 'travel matching set' }
      : null;
    const res = await request.get('/api/runway/products/0123456789ab/click?roundId=deadbeefcafe');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://shop.example.com/products/travel-set');
    expect(res.headers['cache-control']).toContain('no-store');
    expect((await request.get('/api/runway/products/0123456789ab/click')).status).toBe(302);
    mindcaseDaily.getProductById = async () => null;
    expect((await request.get('/api/runway/products/0123456789ab/click')).status).toBe(404);
    expect((await request.get('/api/runway/products/not-a-product/click')).status).toBe(404);
  });

  it('POST /rounds forwards acquisition attribution to the engine', async () => {
    const origStart = engine.startRound;
    let seen;
    engine.startRound = async (_chatId, opts) => {
      seen = opts;
      return {
        status: 'started',
        round: { roundId: 'abc123abc123', deadline: Date.now() + 180000 },
        theme: { id: 'y2k-revival', name: 'Y2K Revival', brief: 'Y2K, but make it yours.' },
        persona: { key: 'miranda', name: 'Miranda' },
        messages: [],
        trend: null,
      };
    };
    try {
      const acquisition = { source: 'TikTok', campaign: 'BreakTheFeed', creative: 'Pilot-A' };
      const res = await request.post('/api/runway/rounds').send({ playerId: crypto.randomUUID(), acquisition });
      expect(res.status).toBe(201);
      expect(seen.surface).toBe('web');
      expect(seen.acquisition).toEqual(acquisition);
    } finally {
      engine.startRound = origStart;
    }
  });

  it('POST /rounds accepts an optional ref and ignores bad refs', async () => {
    const state = require('../lib/runway/state');
    const refId = 'cafef00dbabe';
    await state.saveResult(refId, {
      roundId: refId, themeId: 'villain-era', themeName: 'Villain Era', persona: 'miranda',
      scores: { theme: 8, cohesion: 7, styling: 6 }, total: 7.0, verdict: 'Sharp.',
      fixHint: null, fix: null, late: false, provider: 'venice', createdAt: Date.now(),
    });
    // valid existing ref → round starts
    const ok = await request.post('/api/runway/rounds').send({ playerId: PID, ref: refId });
    expect(ok.status).toBe(201);
    // nonexistent / malformed refs are ignored, round still starts
    expect((await request.post('/api/runway/rounds').send({ playerId: PID, ref: 'abcdef012345' })).status).toSatisfy((s) => [201, 429].includes(s));
    expect((await request.post('/api/runway/rounds').send({ playerId: PID, ref: 'not-hex!' })).status).toSatisfy((s) => [201, 429].includes(s));
  });
});

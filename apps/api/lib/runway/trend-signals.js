/**
 * Map live social signals onto Runway's curated theme vocabulary.
 *
 * The game does not freestyle themes straight from social text: raw trend text
 * is evidence only. The playable prompt stays inside the editorially curated
 * theme list, which keeps judging, fix matching, and copy moderation stable.
 */

const { THEMES, FREESTYLE_ID } = require('./themes');

/** Curated fashion phrases that can evidence each theme. */
const THEME_SIGNAL_TERMS = {
  'brat-summer': ['brat summer', 'brat', 'lime green', 'club outfit', 'charli xcx'],
  'quiet-luxury': ['quiet luxury', 'stealth wealth', 'minimalist outfit', 'neutral outfit', 'capsule wardrobe'],
  'off-duty-model': ['off duty model', 'model off duty', 'oversized blazer', 'street style'],
  'rooftop-brunch': ['brunch outfit', 'rooftop brunch', 'summer brunch', 'day party outfit'],
  'first-date': ['first date outfit', 'date night outfit', 'date outfit'],
  'job-interview-creative': ['creative interview outfit', 'interview outfit', 'office siren', 'workwear'],
  'y2k-revival': ['y2k', 'y2k outfit', 'low rise', 'baby tee', '2000s fashion'],
  'dark-academia': ['dark academia', 'academia outfit', 'tweed jacket', 'library outfit'],
  'coastal-grandmother': ['coastal grandmother', 'linen outfit', 'coastal chic'],
  gorpcore: ['gorpcore', 'hiking outfit', 'outdoor fashion', 'trail outfit', 'arcteryx', "arc'teryx"],
  monochrome: ['monochrome outfit', 'all white outfit', 'all black outfit', 'one colour outfit', 'one color outfit'],
  'clash-on-purpose': ['pattern clash', 'print clash', 'mixed prints', 'maximalist outfit'],
  'ankara-modern': ['ankara', 'ankara styles', 'african print', 'wax print', 'kente'],
  'nairobi-night-out': ['nairobi night out', 'westlands', ' Nairobi ', 'kenyan fashion'],
  'wedding-guest': ['wedding guest outfit', 'wedding guest dress', 'wedding outfit'],
  festival: ['festival outfit', 'coachella', 'rave outfit', 'concert outfit'],
  'airport-fit': ['airport outfit', 'airport fit', 'travel outfit', 'plane outfit'],
  'villain-era': ['villain era', 'leather trench', 'black leather outfit', 'mob wife'],
  'sports-luxe': ['sports luxe', 'athleisure', 'sporty chic', 'tennis outfit'],
  'jersey-styled': ['football jersey outfit', 'soccer jersey outfit', 'jersey styling', 'blokecore', 'matchday outfit'],
  'thrift-flip': ['thrift flip', 'thrifted outfit', 'thrifting', 'secondhand fashion', 'vintage outfit'],
  'one-colour-pop': ['pop of colour', 'pop of color', 'red accent outfit', 'neutral outfit'],
  'cozy-but-chic': ['cozy chic', 'cosy chic', 'sweater weather', 'knitwear outfit', 'cozy outfit'],
  'art-gallery-opening': ['gallery opening outfit', 'art gallery outfit', 'avant garde outfit'],
  'denim-on-denim': ['denim on denim', 'double denim', 'canadian tuxedo', 'denim outfit'],
  'old-money-weekend': ['old money', 'old money outfit', 'country club outfit', 'tennis club', 'preppy outfit'],
  'red-carpet-diy': ['red carpet outfit', 'black tie outfit', 'gala outfit', 'award show'],
};


/** Bounded shopping queries used after a theme is chosen. */
const THEME_PRODUCT_QUERIES = {
  'brat-summer': 'lime green club top',
  'quiet-luxury': 'neutral wool coat minimalist',
  'off-duty-model': 'oversized blazer women',
  'rooftop-brunch': 'summer brunch dress',
  'first-date': 'date night outfit top',
  'job-interview-creative': 'creative workwear blazer',
  'y2k-revival': 'y2k baby tee low rise jeans',
  'dark-academia': 'tweed jacket knit vest',
  'coastal-grandmother': 'linen shirt cream trousers',
  gorpcore: 'technical outdoor jacket',
  monochrome: 'monochrome outfit piece',
  'clash-on-purpose': 'mixed print statement jacket',
  'ankara-modern': 'ankara print dress',
  'nairobi-night-out': 'black going out top',
  'wedding-guest': 'wedding guest dress',
  festival: 'festival outfit top',
  'airport-fit': 'travel matching set',
  'villain-era': 'black leather trench coat',
  'sports-luxe': 'athleisure matching set',
  'jersey-styled': 'football jersey shirt',
  'thrift-flip': 'vintage denim jacket',
  'one-colour-pop': 'red statement accessory',
  'cozy-but-chic': 'chunky knit sweater',
  'art-gallery-opening': 'avant garde minimalist jacket',
  'denim-on-denim': 'denim jacket jeans',
  'old-money-weekend': 'cable knit sweater loafers',
  'red-carpet-diy': 'black evening dress',
};

function productQueryForTheme(theme) {
  if (!theme?.id) return 'fashion clothing';
  return THEME_PRODUCT_QUERIES[theme.id] || `${theme.name} fashion`;
}

const termList = (themeId) =>
  (THEME_SIGNAL_TERMS[themeId] || [themeId.replace(/-/g, ' ')])
    .slice()
    .sort((a, b) => b.length - a.length);

function normaliseText(value) {
  return ` ${String(value || '').toLowerCase().replace(/[_#]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
}

function shortText(value, max = 90) {
  const s = String(value || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function engagementWeight(row) {
  const engagement = Number(row?.views || 0) + Number(row?.likes || 0) + Number(row?.comments || 0) * 3 + Number(row?.shares || 0) * 4;
  return 0.5 + Math.min(1.5, Math.log10(engagement + 1) / 5);
}

function rowsFromSignals({ trendRows = [], postRows = [] } = {}) {
  const rows = [];
  for (const row of trendRows || []) {
    const text = row?.trend || row?.name || '';
    if (!text) continue;
    const rank = Number(row?.rank) || 50;
    rows.push({
      source: 'x',
      text,
      weight: Math.max(0.2, (51 - rank) / 50),
      url: row?.trendUrl || null,
    });
  }
  for (const row of postRows || []) {
    const hashtags = Array.isArray(row?.hashtags) ? row.hashtags.join(' ') : '';
    const text = [row?.caption, hashtags, row?.sourceQuery].filter(Boolean).join(' ');
    if (!text.trim()) continue;
    rows.push({
      source: 'tiktok',
      text,
      weight: engagementWeight(row),
      url: row?.postUrl || null,
    });
  }
  return rows;
}

function scoreTheme(theme, signalRows) {
  const terms = termList(theme.id);
  let score = 0;
  const matches = [];
  for (const row of signalRows) {
    const haystack = normaliseText(row.text);
    for (const term of terms) {
      if (haystack.includes(normaliseText(term))) {
        score += row.weight;
        matches.push({
          source: row.source,
          term,
          text: shortText(row.text),
          url: row.url,
          weight: Number(row.weight.toFixed(3)),
        });
        break;
      }
    }
  }
  return { theme, score, matches };
}

/**
 * Pick the best-supported curated theme. Returns null when the evidence is
 * too thin — callers then use their deterministic editorial fallback.
 */
function chooseThemeFromSignals({ trendRows = [], postRows = [], excludeIds = [], minScore = 0.7 } = {}) {
  const rows = rowsFromSignals({ trendRows, postRows });
  const excluded = new Set([FREESTYLE_ID, ...(excludeIds || [])]);
  const scored = THEMES
    .filter((theme) => !excluded.has(theme.id))
    .map((theme) => scoreTheme(theme, rows))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.theme.id.localeCompare(b.theme.id));
  const best = scored[0];
  if (!best || best.score < minScore) {
    return { theme: null, score: 0, evidence: [], scannedSignals: rows.length };
  }
  return {
    theme: best.theme,
    score: Number(best.score.toFixed(3)),
    evidence: best.matches
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 3),
    scannedSignals: rows.length,
  };
}

module.exports = {
  THEME_SIGNAL_TERMS,
  THEME_PRODUCT_QUERIES,
  productQueryForTheme,
  rowsFromSignals,
  scoreTheme,
  chooseThemeFromSignals,
};

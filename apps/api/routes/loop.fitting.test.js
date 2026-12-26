import { createRequire } from 'node:module';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import express from 'express';
import supertest from 'supertest';

const require = createRequire(import.meta.url);

// The router destructures its dependencies at load time, so stub the CommonJS
// modules in the native require cache before loading it.
const state = { funnel: [] };

const stubbed = ['../lib/db', '../lib/funnel', '../lib/linq-client'];
const exportsFor = {
  '../lib/db': () => ({ getDb: () => ({}) }),
  '../lib/funnel': () => ({ logFunnelEvent: (_db, event) => state.funnel.push(event) }),
  '../lib/linq-client': () => ({ sendMessage: async () => ({ ok: true }) }),
};

let router;

beforeAll(() => {
  for (const rel of stubbed) {
    const id = require.resolve(rel);
    require.cache[id] = { id, filename: id, loaded: true, exports: exportsFor[rel]() };
  }
  delete require.cache[require.resolve('./loop')];
  router = require('./loop');
});

afterAll(() => {
  for (const rel of stubbed) delete require.cache[require.resolve(rel)];
  delete require.cache[require.resolve('./loop')];
});

beforeEach(() => {
  state.funnel = [];
});

function app() {
  const a = express();
  a.use(express.json());
  a.use('/api/loop', router);
  return a;
}

const SHIRT = 'a5a3c4cc-d672-42df-99c2-b4eb774f4bbb';
const post = (body) => supertest(app()).post('/api/loop/event').send(body);

describe('loop fitting events', () => {
  it.each([
    ['fitting_listing_shown', 'picker'],
    ['fitting_listing_click', 'result'],
  ])(
    'accepts %s and strips non-whitelisted metadata',
    async (type, stage) => {
      const res = await post({
        type,
        meta: { stage, listingId: SHIRT.toUpperCase(), photo: 'data:xyz', url: 'https://evil.example' },
      });
      expect(res.status).toBe(200);
      expect(state.funnel).toEqual([
        {
          eventType: type,
          source: 'web',
          metadata: { stage, listingId: SHIRT },
        },
      ]);
    },
  );

  it.each([
    ['invalid stage', { type: 'fitting_listing_shown', meta: { stage: 'checkout', listingId: SHIRT } }],
    ['malformed UUID', { type: 'fitting_listing_click', meta: { stage: 'result', listingId: 'not-a-uuid' } }],
    ['missing UUID', { type: 'fitting_listing_shown', meta: { stage: 'result' } }],
    ['array type', { type: ['closet_add'], meta: {} }],
    ['nonstring type', { type: 42, meta: {} }],
  ])('rejects %s with 400 and writes nothing', async (_name, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(state.funnel).toEqual([]);
  });

  it('leaves existing event types untouched', async () => {
    const res = await post({ type: 'closet_add', meta: { listingId: SHIRT, note: 'x' } });
    expect(res.status).toBe(200);
    expect(state.funnel).toEqual([
      { eventType: 'closet_add', source: 'web', metadata: { listingId: SHIRT, note: 'x' } },
    ]);
  });
});

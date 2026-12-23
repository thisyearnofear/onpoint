import { describe, expect, it } from 'vitest';
import fs from 'node:fs';

describe('server route mounting order', () => {
  it('keeps the broad pending-negotiations parser after large-body runway routes', () => {
    const source = fs.readFileSync(new URL('./server.js', import.meta.url), 'utf8');
    const runwayMount = source.indexOf("app.use('/api/runway', json10mb");
    const negotiationsMount = source.indexOf("app.use('/api', json10kb, agentPollRateLimit, require('./routes/pending-negotiations'))");
    const notFound = source.indexOf('// ── 404 Handler');
    expect(runwayMount).toBeGreaterThan(-1);
    expect(negotiationsMount).toBeGreaterThan(runwayMount);
    expect(notFound).toBeGreaterThan(negotiationsMount);
  });
});

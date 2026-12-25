import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, unlink, writeFile, rmdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./clothsy-eval.mjs', import.meta.url));

test('the evaluation ledger protects the reserve even on fallback or interrupted requests', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'onpoint-budget-'));
  const file = path.join(dir, 'ledger.json');
  const read = async () => JSON.parse(await readFile(file, 'utf8'));
  const budget = { clothsyAllocation: 20, plannedJudgeAndContingencyReserve: 16, selfImposedPreSubmissionCap: 4 };
  await writeFile(file, JSON.stringify({ entries: [], budget }));
  const attempts = [];
  let reply = { provider: 'venice', cached: false, generatedImage: 'approximation' };
  const server = createServer(async (req, res) => {
    req.resume();
    attempts.push((await read()).entries.at(-1)?.response.status);
    res.end(JSON.stringify(reply));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.close();
    await unlink(file);
    await rmdir(dir);
  });
  async function run(expected, ...args) {
    const child = spawn(process.execPath, [
      script, `--target=http://127.0.0.1:${server.address().port}`, `--ledger=${file}`, ...args,
    ]);
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { output += chunk; });
    const [code] = await once(child, 'close');
    assert.equal(code, expected, output);
    return output;
  }

  const batch = ['--live', '--case=model2-dress,model1-jacket', '--max-credits=2'];
  assert.match(await run(0), /DRY RUN/);
  assert.match(await run(1, '--live'), /explicit --case/);
  assert.deepEqual(attempts, []);
  await run(2, ...batch);
  assert.deepEqual(attempts, ['pending']);
  const ledger = await read();
  assert.equal(ledger.entries[0].creditAccounting.clothsyCreditSpentEstimate, null);
  assert.match(await run(1, ...batch), /Reconcile/);
  ledger.entries[0].creditAccounting.clothsyCreditSpentEstimate = 0;
  await writeFile(file, JSON.stringify(ledger));

  reply = { provider: 'clothsy-ai', imageConditioned: true, generatedImage: 'https://example.test/result.jpg' };
  await run(0, ...batch);
  assert.equal((await read()).budget.creditsSpentRecorded, 2);
  assert.match(await run(1, ...batch), /only 1 remain/);
  reply = { provider: 'venice', cached: true, generatedImage: 'cached fallback' };
  await run(2, '--live', '--case=model2-jersey');
  assert.equal((await read()).budget.creditsSpentRecorded, 2);
  assert.match(await run(1, '--live', '--case=model2-dress'), /only 0 remain/);
  assert.deepEqual(attempts, Array(4).fill('pending'));
});

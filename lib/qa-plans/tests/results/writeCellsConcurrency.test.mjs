import { afterEach, beforeEach, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { seedQaRun } from '../../../../skills/qa-wdio-author/scripts/test/inputs/fixtures/qaRun.mjs';
import { startWriter, settleOrWait } from './fixtures/writerProcess.mjs';

let root;
let workers;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'qa-writer-process-')); workers = []; });
afterEach(async () => {
  await Promise.all(workers.map(worker => worker.stop()));
  rmSync(root, { recursive: true, force: true });
});
const writer = (...args) => { const worker = startWriter(...args); workers.push(worker); return worker; };
function fixture() {
  const seed = seedQaRun(root);
  const before = seed.results.replace('| Major | | | |', '| Major | real | confirmed | |')
    .replace('| Browse metadata,', '| Browse \\| metadata,').replace(/\n/g, '\r\n');
  writeFileSync(seed.resultsPath, before);
  return { ...seed, before };
}

it.each(['Jira', 'Spec'])('serializes independent processes when %s publishes first, including a run alias', async column => {
  const seed = fixture();
  const alias = join(root, 'run-alias');
  symlinkSync(seed.qaRun, alias, 'dir');
  const firstValue = column === 'Jira' ? 'BCIN-9999' : 'tests/wdio/a.spec.js';
  const secondColumn = column === 'Jira' ? 'Spec' : 'Jira';
  const secondValue = secondColumn === 'Jira' ? 'BCIN-9999' : 'tests/wdio/a.spec.js';
  const first = writer(seed.qaRun, column, firstValue, 'publish');
  await first.wait('publishing');
  const second = writer(alias, secondColumn, secondValue);
  await second.wait('starting');
  await settleOrWait(second.wait('done'));
  first.resume();
  expect(await first.wait('done')).toMatchObject({ result: { written: true } });
  expect(await second.wait('done')).toMatchObject({ result: { written: true } });
  expect(readFileSync(seed.resultsPath, 'utf8')).toBe(seed.before
    .replace('| confirmed | |', '| confirmed | BCIN-9999 |')
    .replace('| yes | |', '| yes | tests/wdio/a.spec.js |'));
  expect(readFileSync(seed.planPath, 'utf8')).toBe(seed.plan);
});

it('reads fresh gates after waiting and detects a human edit during selection', async () => {
  const seed = fixture();
  const first = writer(seed.qaRun, 'Jira', 'BCIN-9999', 'select');
  await first.wait('selected');
  const second = writer(seed.qaRun, 'Spec', 'tests/wdio/a.spec.js');
  await second.wait('starting');
  await settleOrWait(second.wait('done'));
  const revoked = seed.before.replace('| yes | |', '| [ ] | |');
  writeFileSync(seed.resultsPath, revoked);
  first.resume();
  expect(await first.wait('done')).toMatchObject({ error: expect.stringMatching(/changed before writeback/) });
  expect(await second.wait('done')).toMatchObject({ error: expect.stringMatching(/human gate is closed/) });
  expect(readFileSync(seed.resultsPath, 'utf8')).toBe(revoked);
});

it('releases a crashed process lock without losing other bytes or stealing a live hold', async () => {
  const seed = fixture();
  const first = writer(seed.qaRun, 'Jira', 'BCIN-9999', 'publish');
  await first.wait('publishing');
  const second = writer(seed.qaRun, 'Spec', 'tests/wdio/a.spec.js');
  await second.wait('starting');
  expect(await settleOrWait(second.wait('done'))).toBeUndefined();
  expect(readFileSync(seed.resultsPath, 'utf8')).toBe(seed.before);
  await first.stop();
  expect(await second.wait('done')).toMatchObject({ result: { written: true } });
  expect(readFileSync(seed.resultsPath, 'utf8')).toBe(seed.before.replace('| yes | |', '| yes | tests/wdio/a.spec.js |'));
});

it('surfaces publication failure and releases the lock for the next process', async () => {
  const seed = fixture();
  const failed = writer(seed.qaRun, 'Jira', 'BCIN-9999', 'fail');
  expect(await failed.wait('done')).toMatchObject({ error: 'publication failed' });
  expect(readFileSync(seed.resultsPath, 'utf8')).toBe(seed.before);
  const retry = writer(seed.qaRun, 'Jira', 'BCIN-9999');
  expect(await retry.wait('done')).toMatchObject({ result: { written: true } });
  expect(readFileSync(seed.resultsPath, 'utf8')).toBe(seed.before.replace('| confirmed | |', '| confirmed | BCIN-9999 |'));
});

it.each(['Jira', 'Spec'])('refuses overwriting a filled %s cell after waiting for its publisher', async column => {
  const seed = fixture();
  const first = writer(seed.qaRun, column, 'already-recorded', 'publish');
  await first.wait('publishing');
  const second = writer(seed.qaRun, column, 'replacement');
  await second.wait('starting');
  await settleOrWait(second.wait('done'));
  first.resume();
  expect(await first.wait('done')).toMatchObject({ result: { written: true } });
  expect(await second.wait('done')).toMatchObject({ error: expect.stringMatching(/already has a/) });
  expect(readFileSync(seed.resultsPath, 'utf8')).toContain('already-recorded');
  expect(readFileSync(seed.resultsPath, 'utf8')).not.toContain('replacement');
});

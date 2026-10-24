import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';
import { runDirFixture, validRunFiles } from './runDirFixture.mjs';

const golden = await readFile(new URL('../fixtures/run-golden/test-results.md', import.meta.url), 'utf8');
const cliPath = fileURLToPath(new URL('../../cli.mjs', import.meta.url));
const directories = [];
afterEach(async () => { await Promise.all(directories.splice(0).map(dir => rm(dir, { recursive: true, force: true }))); });
async function fixture(text = golden) {
  const dir = await mkdtemp(join(tmpdir(), 'qa-run-cli-'));
  directories.push(dir);
  await writeFile(join(dir, 'test-results.md'), text);
  return dir;
}
function invoke(command, dir) {
  const result = spawnSync(process.execPath, [cliPath, command, dir], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
  expect(result.error).toBeUndefined();
  expect(result.stderr).toBe('');
  return { status: result.status, output: JSON.parse(result.stdout) };
}

it.each(['defects-real', 'automation-approved'])('the %s CLI gate stays closed until a human approves', async command => {
  const dir = await fixture();
  expect(invoke(command, dir)).toEqual({ status: 1, output: { open: false, rows: [], filePath: join(dir, 'test-results.md') } });
});

it('the real CLI opens for a real defect and returns its exact source row', async () => {
  const dir = await fixture(golden.replace('| Major | | | |', '| Major | real | | |'));
  const { status, output } = invoke('defects-real', dir);
  expect(status).toBe(0);
  expect(output).toMatchObject({ open: true, rows: [{ id: 'DC-1', verdict: 'real', source: { filePath: join(dir, 'test-results.md') } }] });
});

it('the real CLI opens for an approved automation row', async () => {
  const dir = await fixture(golden.replace('| TC-01 | P0 | Browse metadata, add an object, apply and run the report | | |',
    '| TC-01 | P0 | Browse metadata, add an object, apply and run the report | **approved** | |'));
  expect(invoke('automation-approved', dir)).toMatchObject({ status: 0, output: { open: true, rows: [{ case: 'TC-01' }] } });
});

it.each([
  ['defects-real', '| Major | | | |', '| Major | real | | BCIN-123 |'],
  ['automation-approved', '| TC-01 | P0 | Browse metadata, add an object, apply and run the report | | |',
    '| TC-01 | P0 | Browse metadata, add an object, apply and run the report | yes | specs/report.spec.js |'],
])('the %s CLI avoids creating completed work twice', async (command, before, after) => {
  const dir = await fixture(golden.replace(before, after));
  expect(invoke(command, dir)).toMatchObject({ status: 1, output: { open: false, rows: [] } });
});

it('the run CLI names a malformed file and table', async () => {
  const dir = await fixture(golden.replace('| Major | | | |', '| Major | | |'));
  expect(invoke('defects-real', dir)).toMatchObject({ status: 3,
    output: { open: false, filePath: join(dir, 'test-results.md'), problem: expect.stringContaining('malformed Defect candidates row') } });
});

it('the run CLI names a missing results file', async () => {
  const dir = await fixture();
  await rm(join(dir, 'test-results.md'));
  expect(invoke('automation-approved', dir)).toMatchObject({ status: 3,
    output: { open: false, filePath: join(dir, 'test-results.md'), problem: expect.stringContaining('cannot read file') } });
});

const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));
function validateRun(...args) {
  const result = spawnSync(process.execPath, ['lib/qa-plans/cli.mjs', 'validate-run', ...args], { cwd: repoRoot, encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
  expect(result.error).toBeUndefined();
  expect(result.stderr).toBe('');
  return { status: result.status, output: JSON.parse(result.stdout) };
}

it('the validate-run CLI exits 0 for a readable run folder', async () => {
  const run = await runDirFixture();
  directories.push(run.dir);
  expect(validateRun(run.dir)).toEqual({ status: 0, output: { ok: true, filePath: join(run.dir, 'test-results.md'), problems: [] } });
});

it('the validate-run CLI exits 1 and lists problems by file', async () => {
  const run = await runDirFixture({ ...validRunFiles(), 'findings/blockers/B-01.md': '# Blocker\n' });
  directories.push(run.dir);
  const { status, output } = validateRun(run.dir);
  expect(status).toBe(1);
  expect(output).toMatchObject({ ok: false, filePath: join(run.dir, 'test-results.md') });
  expect(output.problems).toContainEqual({ file: 'findings/blockers/B-01.md', problem: expect.stringMatching(/^blocker-format:/) });
});

it('the validate-run CLI exits 3 for an unreadable run or bad usage', async () => {
  const dir = await fixture();
  await rm(join(dir, 'test-results.md'));
  expect(validateRun(dir)).toMatchObject({ status: 3, output: { ok: false, filePath: join(dir, 'test-results.md'),
    problems: [{ file: 'test-results.md', problem: expect.stringContaining('cannot read file') }] } });
  expect(validateRun()).toMatchObject({ status: 3, output: { problem: expect.stringContaining('validate-run <runDir>') } });
}, 45000); // 2 spawns × 20000ms + setup headroom

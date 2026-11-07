import { afterEach, expect, it } from 'vitest';
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { collect } from '../../lib/ingest/rawCollector.mjs';
import { contextFixture } from '../../../../../lib/qa-plans/tests/context/fixture.mjs';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';

const roots = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });
async function fixture(options) {
  const root = await mkdtemp(join(tmpdir(), 'knowledge-qa-plans-'));
  roots.push(root);
  return { root, kb: join(root, 'knowledge'), ...await contextFixture(join(root, 'qa-plans'), options) };
}
function cli(kb, args, command = 'ingest/cmd-collect.mjs') {
  const script = resolve(dirname(fileURLToPath(import.meta.url)), '../../lib', command);
  return spawnSync(process.execPath, [script, kb, ...args],
    { encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_MAIN_ROOT: '/does-not-exist' } });
}

it('collects only explicit run documents with split cases and findings and a usable compile input', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, async () => {
  const { root, kb, runDir, resultPath } = await fixture({ split: true, state: 'paused: waiting for user' });
  const before = await readFile(resultPath, 'utf8');
  await writeFile(join(runDir, '.env'), 'QA_PASSWORD=private');
  await writeFile(join(runDir, 'findings/issues/unreferenced.md'), 'unrelated');
  const result = cli(kb, ['--source', 'qa-plans', '--run', 'BCIN-8171', '--qa-run', runDir]);
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain('compile --source qa-plans --run BCIN-8171/2026-10-23-1405');
  const staged = join(kb, 'raw/qa-plans/BCIN-8171/2026-10-23-1405');
  const projection = await readFile(join(staged, 'qa-plans-source.md'), 'utf8');
  expect(projection).toContain('[test-plan.md](test-plan.md)');
  expect(projection).not.toContain('](../../test-plan.md)');
  expect(await readFile(join(staged, 'cases/functional.md'), 'utf8')).toContain('TC-12');
  expect(await readFile(join(staged, 'runs/2026-10-23-1405/findings/issues/I-03-blank-owner-sort-unstable.md'), 'utf8')).toContain('Seen 1 of 3');
  const entries = await readdir(staged, { recursive: true });
  expect(entries.some(path => /\.env|unreferenced|\.png$/.test(path))).toBe(false);
  expect(await readFile(resultPath, 'utf8')).toBe(before);
  const compiled = cli(kb, ['--source', 'qa-plans', '--run', 'BCIN-8171/2026-10-23-1405'], 'compile/cmd-compile.mjs');
  expect(compiled.status, compiled.stderr).toBe(0);
  const manifest = await readFile(join(staged, 'spawn_manifest_compile.json'), 'utf8');
  for (const expected of ['TC-12', 'DateTime', 'Seen 1 of 3', 'paused: waiting for user', 'needs-info']) expect(manifest).toContain(expected);
  expect(await readdir(root)).toEqual(expect.arrayContaining(['qa-plans', 'knowledge']));
});

it('keeps multiple explicit runs in separate deterministic staging directories', async () => {
  const { root, kb, runDir } = await fixture();
  const second = await contextFixture(join(root, 'qa-plans'), { runId: 'second-run' });
  const raw = join(kb, 'raw');
  const first = await collect('/unused', 'qa-plans', 'BCIN-8171', raw, { sourceRunDir: runDir });
  const later = await collect('/unused', 'qa-plans', 'BCIN-8171', raw, { sourceRunDir: second.runDir });
  expect(first.compileRun).toBe('BCIN-8171/2026-10-23-1405');
  expect(later.compileRun).toBe('BCIN-8171/second-run');
  expect(await readdir(join(raw, 'qa-plans/BCIN-8171'))).toEqual(['2026-10-23-1405', 'second-run']);
});

it('requires --qa-run with a value and rejects it for legacy sources', { timeout: 4 * NODE_TIMEOUT_MS + 5000 }, async () => {
  const { kb, runDir } = await fixture();
  for (const args of [[], ['--qa-run'], ['--qa-run', '--other']]) {
    const result = cli(kb, ['--source', 'qa-plans', '--run', 'BCIN-8171', ...args]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('--qa-run');
  }
  const legacy = cli(kb, ['--source', 'qa-browser-test', '--run', 'BCIN-8171', '--qa-run', runDir]);
  expect(legacy.status).toBe(2);
});

it('refuses mismatched feature identity without writing staging', async () => {
  const { kb, runDir } = await fixture();
  const result = cli(kb, ['--source', 'qa-plans', '--run', 'BCIN-9999', '--qa-run', runDir]);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('identity');
  await expect(readdir(kb)).rejects.toThrow(/ENOENT/);
});

it('refuses account secrets in referenced Markdown before staging any files', async () => {
  const { kb, runDir } = await fixture();
  await writeFile(join(runDir, 'findings/issues/I-03-blank-owner-sort-unstable.md'), '# Finding\nQA_PASSWORD=private\n');
  const result = cli(kb, ['--source', 'qa-plans', '--run', 'BCIN-8171', '--qa-run', runDir]);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('secret-scan-failed');
  await expect(readdir(kb)).rejects.toThrow(/ENOENT/);
});

it('refreshes a live run after human status and verdict edits without changing another run', async () => {
  const { kb, runDir, resultPath, root } = await fixture({ state: 'paused: waiting for verdict' });
  const other = await contextFixture(join(root, 'qa-plans'), { runId: 'other-run' });
  const raw = join(kb, 'raw');
  const collectRun = () => collect('/unused', 'qa-plans', 'BCIN-8171', raw, { sourceRunDir: runDir });
  const first = await collectRun();
  const second = await collect('/unused', 'qa-plans', 'BCIN-8171', raw, { sourceRunDir: other.runDir });
  const otherPath = second.collected.find(path => path.endsWith('/test-results.md'));
  const otherBytes = await readFile(otherPath, 'utf8');
  expect((await collectRun()).collected).toEqual([]);
  const edited = (await readFile(resultPath, 'utf8')).replace('paused: waiting for verdict', 'finished').replace('needs-info | verify source', 'real | source verified');
  await writeFile(resultPath, edited);
  const refreshed = await collectRun();
  expect(refreshed.compileRun).toBe(first.compileRun);
  const compiled = cli(kb, ['--source', 'qa-plans', '--run', first.compileRun], 'compile/cmd-compile.mjs');
  expect(compiled.status, compiled.stderr).toBe(0);
  const manifest = await readFile(join(kb, 'raw/qa-plans', first.compileRun, 'spawn_manifest_compile.json'), 'utf8');
  expect(manifest).toContain('Run state: finished');
  expect(manifest).toContain('real | source verified');
  expect(manifest).not.toContain('paused: waiting for verdict');
  expect(await readFile(otherPath, 'utf8')).toBe(otherBytes);
  expect(await readFile(resultPath, 'utf8')).toBe(edited);
});

it('refuses a staging directory symlink before writing outside knowledge staging', async () => {
  const { kb, runDir, root } = await fixture();
  const raw = join(kb, 'raw');
  const outside = join(root, 'outside');
  await mkdir(raw, { recursive: true });
  await mkdir(outside);
  await symlink(outside, join(raw, 'qa-plans'));
  await expect(collect('/unused', 'qa-plans', 'BCIN-8171', raw, { sourceRunDir: runDir })).rejects.toThrow(/symlink/);
  expect(await readdir(outside)).toEqual([]);
});

it('rejects a traversing relative reference inside a finding without staging', async () => {
  const { kb, runDir } = await fixture();
  await writeFile(join(runDir, 'findings/issues/I-03-blank-owner-sort-unstable.md'), '# Finding\n[private](../../../../../private.md)\n');
  const result = cli(kb, ['--source', 'qa-plans', '--run', 'BCIN-8171', '--qa-run', runDir]);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('confined');
  await expect(readdir(kb)).rejects.toThrow(/ENOENT/);
});

it('collects and compiles a per-platform feature folder under its own folder name', { timeout: NODE_TIMEOUT_MS + 5000 }, async () => {
  const { kb, runDir } = await fixture({ feature: 'BCIN-8171-web' });
  const raw = join(kb, 'raw');
  const result = await collect('/unused', 'qa-plans', 'BCIN-8171-web', raw, { sourceRunDir: runDir });
  expect(result.compileRun).toBe('BCIN-8171-web/2026-10-23-1405');
  expect(await readdir(join(raw, 'qa-plans'))).toEqual(['BCIN-8171-web']);
  const compiled = cli(kb, ['--source', 'qa-plans', '--run', result.compileRun], 'compile/cmd-compile.mjs');
  expect(compiled.status, compiled.stderr).toBe(0);
});

it('still rejects malformed qa-plans feature folders and suffixes on other sources', { timeout: 3 * NODE_TIMEOUT_MS + 5000 }, async () => {
  const { kb, runDir } = await fixture({ feature: 'BCIN-8171-web' });
  for (const key of ['BCIN-8171-Web', 'BCIN-8171-2', '../x']) {
    await expect(collect('/unused', 'qa-plans', key, join(kb, 'raw'), { sourceRunDir: runDir })).rejects.toThrow(/Invalid run key/);
  }
  await expect(collect('/unused', 'qa-browser-test', 'BCIN-8171-web', join(kb, 'raw'))).rejects.toThrow(/Invalid run key/);
  for (const run of ['BCIN-8171-2/run', 'BCIN-8171-Web/run', '../x/run']) {
    expect(cli(kb, ['--source', 'qa-plans', '--run', run], 'compile/cmd-compile.mjs').status).toBe(2);
  }
});

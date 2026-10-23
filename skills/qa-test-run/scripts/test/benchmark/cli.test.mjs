import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';
import { tree, run } from './fixtures.mjs';

const cli = fileURLToPath(new URL('../../benchmark.mjs', import.meta.url));
const fixtures = [];
afterEach(async () => { await Promise.all(fixtures.splice(0).map(f => f.dispose())); });
async function setup() { const f = await tree(); fixtures.push(f); return f.root; }

it('the real CLI writes only BENCHMARK.md at its explicit root and keeps source bytes', async () => {
  const root = await setup();
  const source = await run(root, { candidates: [['duplicate', 'BCIN-9', 'BCIN-9']] });
  const plan = join(root, 'BCIN-1', 'test-plan.md');
  await writeFile(plan, 'Owner-authored plan\n');
  const result = spawnSync(process.execPath, [cli, '--root', root, '--offline', '--now', '2026-10-23T10:00:00Z'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, TZ: 'America/Los_Angeles' } });
  expect(result.error).toBeUndefined();
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(join(root, 'BENCHMARK.md'));
  expect(result.stderr).toBe('');
  expect(await readFile(join(root, 'BENCHMARK.md'), 'utf8')).toContain('| Overall | 1 / 1 (100.0%)');
  expect(await readFile(source.file, 'utf8')).toBe(source.text);
  expect(await readFile(plan, 'utf8')).toBe('Owner-authored plan\n');
}, 25000);

it('the real CLI uses the configured QA_PLANS_ROOT when no explicit root is given', async () => {
  const root = await setup();
  const result = spawnSync(process.execPath, [cli, '--offline'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, QA_PLANS_ROOT: root } });
  expect(result.error).toBeUndefined();
  expect(result.status).toBe(0);
  expect(await readFile(join(root, 'BENCHMARK.md'), 'utf8')).toContain('0 / 0 (no data)');
}, 25000);

it('the real CLI names malformed source runs and leaves an existing benchmark intact', async () => {
  const root = await setup();
  const source = await run(root);
  await writeFile(source.file, 'Run: malformed\n');
  await writeFile(join(root, 'BENCHMARK.md'), 'Prior report\n');
  const result = spawnSync(process.execPath, [cli, '--root', root, '--offline'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
  expect(result.error).toBeUndefined();
  expect(result.status).toBe(3);
  expect(result.stderr).toContain(source.file);
  expect(await readFile(join(root, 'BENCHMARK.md'), 'utf8')).toBe('Prior report\n');
}, 25000);

it('the public CLI runs the existing Jira wrapper against a fake executable at the external process boundary', async () => {
  const root = await setup();
  await run(root, { candidates: [['real', 'human decision', 'BCIN-12']] });
  const fakeBin = join(root, 'fake-bin');
  await mkdir(fakeBin);
  const payload = { issues: [{ key: 'BCIN-12', fields: { created: '2026-10-23T07:00:00Z', labels: ['qa-bot-found'], status: { name: 'Closed' }, resolution: { name: 'Works as Designed' } } }] };
  await writeFile(join(fakeBin, 'jira'), `#!/bin/sh\nprintf '%s\\n' '${JSON.stringify(payload)}'\n`, { mode: 0o755 });
  const result = spawnSync(process.execPath, [cli, '--root', root, '--now', '2026-10-23T10:00:00Z'], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH}`, JIRA_API_TOKEN: 'fixture-token', JIRA_BASE_URL: 'https://jira.invalid', QA_SKILLS_HOME: root },
  });
  expect(result.error).toBeUndefined();
  expect(result.status).toBe(0);
  const text = await readFile(join(root, 'BENCHMARK.md'), 'utf8');
  expect(text).toContain('| BCIN-1 | BCIN-12 | Works as Designed |');
  expect(text).not.toContain('Skipped:');
}, 25000);

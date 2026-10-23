import { afterEach, expect, it, vi } from 'vitest';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { runPhase0 } from '../../lib/run-lifecycle/phase0.mjs';
import { runPhase1 } from '../../lib/planner-artifacts/phase1.mjs';
import { contextFixture } from '../../../../../lib/qa-plans/tests/context/fixture.mjs';

const roots = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })));
});
async function fixture(options) {
  const root = await mkdtemp(join(tmpdir(), 'summary-qa-plans-'));
  roots.push(root);
  const qa = await contextFixture(join(root, 'qa-plans'), options);
  const runDir = join(root, 'output/qa-summary/BCIN-8171');
  await mkdir(runDir, { recursive: true });
  const bin = join(root, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'jira'), '#!/bin/sh\nprintf \'{"fields":{"summary":"Object browser","subtasks":[]},"issues":[]}\\n\'\n');
  await chmod(join(bin, 'jira'), 0o755);
  vi.stubEnv('PATH', `${bin}:${process.env.PATH}`);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  return { ...qa, qaRunDir: qa.runDir, runDir };
}

it('takes an explicit live run through phase 0 and phase 1 into the summary seed', async () => {
  const { runDir, qaRunDir } = await fixture({ state: 'paused: waiting for rights' });
  expect(await runPhase0('BCIN-8171', runDir, {
    qa_plans_run_dir: qaRunDir, confluence_page_id: '123',
  })).toBe(0);
  const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
  expect(task.qa_plans_run_dir).toBe(qaRunDir);
  expect(await runPhase1('BCIN-8171', runDir)).toBe(0);
  const seed = await readFile(join(runDir, 'context/planner_summary_seed.md'), 'utf8');
  expect(seed).toContain('paused: waiting for rights');
  expect(seed).toContain('RPT_OB_CORE');
  expect(seed).toContain('Shared Reports/QA/ObjectBrowser/RPT_OB_CORE');
  expect(seed).toContain('TC-01');
  expect(seed).toContain('retest with throttled network');
  expect(seed).toContain('needs-info');
  expect(seed).toContain('verify source');
  expect(seed).toContain('not met');
  expect(seed).toContain('incomplete');
  const overview = await readFile(join(runDir, 'context/feature_overview_table.md'), 'utf8');
  expect(overview).toContain('| Release | 26.08 |');
  expect(overview).toContain('| QA Owner | xuyin |');
  const limitations = await readFile(join(runDir, 'context/known_limitations_seed.json'), 'utf8');
  expect(limitations).toContain('retest with throttled network');
});

it('preserves split case details in the phase 1 summary seed', async () => {
  const { runDir, qaRunDir } = await fixture({ split: true });
  expect(await runPhase0('BCIN-8171', runDir, { qa_plans_run_dir: qaRunDir, confluence_page_id: '123' })).toBe(0);
  expect(await runPhase1('BCIN-8171', runDir)).toBe(0);
  const seed = await readFile(join(runDir, 'context/planner_summary_seed.md'), 'utf8');
  expect(seed).toContain('cases/functional.md');
  expect(seed).toContain('TC-12');
  expect(seed).toContain('DateTime');
});

it('blocks phase 0 clearly on a mismatched feature rather than falling back to legacy plans', async () => {
  const { runDir, qaRunDir } = await fixture();
  expect(await runPhase0('BCIN-9999', runDir, { qa_plans_run_dir: qaRunDir, confluence_page_id: '123' })).toBe(2);
  expect(console.error.mock.calls.flat().join('\n')).toMatch(/feature identity/);
});

it('passes QA_PLANS_RUN_DIR through the real orchestration entrypoint to phase 1', async () => {
  const { runDir, qaRunDir } = await fixture({ state: 'running (TC-06)' });
  const result = spawnSync('bash', [resolve('skills/qa-summary/scripts/orchestrate.sh'), 'BCIN-8171', runDir], {
    encoding: 'utf8', timeout: 15000,
    env: { ...process.env, QA_PLANS_RUN_DIR: qaRunDir, CONFLUENCE_PAGE_ID: '123', TEST_SPAWN_OUTPUT_MODE: '', REFRESH_MODE: '' },
  });
  expect(result.status, result.stdout + result.stderr).toBe(0);
  expect(result.stdout).toContain('SPAWN_MANIFEST:');
  const seed = await readFile(join(runDir, 'context/planner_summary_seed.md'), 'utf8');
  expect(seed).toContain('Run state: running: TC-06');
  expect(seed).toContain('Run is incomplete');
});

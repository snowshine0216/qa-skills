// Subprocess smoke tests of `explore.mjs metrics <exploreDir> [--dry-run]` (X7a): the real entry, a real temp main
// root (QA_SKILLS_MAIN_ROOT) and a fixture summary.json. One spawn per case, each inside its own test budget.
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateTaskMetrics } from '../../../../lib/task-metrics/validate.mjs';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';
import { summary } from './metrics/fixtures.mjs';

const CLI = fileURLToPath(new URL('../explore.mjs', import.meta.url));
const BUDGET = { timeout: NODE_TIMEOUT_MS + 5000 };
const REL = `output/qa-test-explore/BCIN-1234/${summary.runId}`;

const setup = ({ withSummary = true } = {}) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'xpl-metrics-cli-')));
  const exploreDir = join(root, REL);
  mkdirSync(exploreDir, { recursive: true });
  if (withSummary) writeFileSync(join(exploreDir, 'summary.json'), `${JSON.stringify(summary)}\n`);
  return { root, exploreDir };
};

const run = (args, root) => spawnSync(process.execPath, [CLI, 'metrics', ...args], {
  encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  env: { PATH: process.env.PATH, HOME: root, QA_SKILLS_MAIN_ROOT: root, CLAUDE_PROJECTS_DIR: join(root, 'projects') },
});

const lines = text => text.trim().split('\n').filter(Boolean).map(l => JSON.parse(l));

describe('explore.mjs metrics (subprocess smoke)', () => {
  it('--dry-run prints a valid explore_run record and writes nothing', BUDGET, () => {
    const { root, exploreDir } = setup();
    const r = run([exploreDir, '--dry-run'], root);
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.dryRun).toBe(true);
    expect(validateTaskMetrics(out.record, { runDir: exploreDir })).toEqual([]);
    expect(out.record).toMatchObject({ task_type: 'explore_run', agent_verdict: 'ok', llm_cost_source: 'unavailable', harness_version: '0.2.0' });
    expect(existsSync(join(exploreDir, 'metrics'))).toBe(false);
  });

  it('writes the record for a path relative to the main root', BUDGET, () => {
    const { root, exploreDir } = setup();
    const r = run([REL], root);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).written).toContain(join(exploreDir, 'metrics'));
  });

  it('exits 0 with a warning line when the folder has no summary.json', BUDGET, () => {
    const { root, exploreDir } = setup({ withSummary: false });
    const r = run([exploreDir], root);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
    expect(lines(r.stderr)).toEqual([{ warning: expect.stringMatching(/no summary\.json/) }]);
  });

  it.each([
    ['no folder', []],
    ['two folders', ['a', 'b']],
    ['an unknown flag', [REL, '--bogus']],
    ['a missing folder', ['output/qa-test-explore/BCIN-1234/nope']],
    ['a folder outside output/qa-test-explore/<x>/<runId>', ['output/qa-test-explore/BCIN-1234']],
  ])('exits 2 with one error line for %s', (_name, args) => {
    const { root } = setup();
    const r = run(args, root);
    expect(r.status).toBe(2);
    expect(lines(r.stderr)).toEqual([{ error: expect.any(String) }]);
  }, NODE_TIMEOUT_MS + 5000);
});

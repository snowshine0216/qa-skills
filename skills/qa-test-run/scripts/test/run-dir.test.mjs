import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';
import { mintRunId } from '../lib/runDir/canonicalRunDir.mjs';

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CHECKOUT_ROOT = resolve(SKILL_ROOT, '../..');
const SCRIPT = 'scripts/run-dir.mjs';
// Each spawn may take up to NODE_TIMEOUT_MS; a test's budget covers all of its spawns.
const ONE_CALL_BUDGET_MS = 25000;
const TWO_CALL_BUDGET_MS = 45000;
const FOUR_CALL_BUDGET_MS = 85000;

const run = (args, mainRoot) => spawnSync(process.execPath, [SCRIPT, ...args], {
  cwd: SKILL_ROOT,
  encoding: 'utf8',
  env: { ...process.env, QA_SKILLS_MAIN_ROOT: mainRoot },
  timeout: NODE_TIMEOUT_MS,
});

describe('run-dir.mjs', () => {
  let root;
  let runsDir;

  beforeEach(() => {
    // realpath: the main-root resolver canonicalizes (/var -> /private/var on macOS).
    root = realpathSync(mkdtempSync(join(tmpdir(), 'qa-test-run-run-dir-')));
    runsDir = join(root, 'output', 'qa-test-run', 'BCIN-1', 'runs');
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('mints a new run folder under the main root, never under this checkout', () => {
    const result = run(['BCIN-1'], root);
    expect(result.status, result.stderr).toBe(0);
    const printed = result.stdout.trim();
    expect(dirname(printed)).toBe(runsDir);
    expect(printed.split('/').at(-1)).toMatch(/^\d{8}-\d{4}$/);
    expect(existsSync(printed)).toBe(true);
    expect(printed.startsWith(`${CHECKOUT_ROOT}/`)).toBe(false);
  }, ONE_CALL_BUDGET_MS);

  it('resolves and creates a resumed run folder by its id', () => {
    const first = run(['BCIN-1', '20261118-1132'], root);
    const again = run(['BCIN-1', '20261118-1132'], root);
    expect([first.status, again.status]).toEqual([0, 0]);
    expect(first.stdout.trim()).toBe(join(runsDir, '20261118-1132'));
    expect(again.stdout).toBe(first.stdout);
    expect(existsSync(join(runsDir, '20261118-1132'))).toBe(true);
  }, TWO_CALL_BUDGET_MS);

  it('refuses to mint over a run that already exists', () => {
    // Occupy this minute and the next, so the mint collides whichever minute it lands in.
    const now = Date.now();
    [now, now + 60000].forEach(ms => mkdirSync(join(runsDir, mintRunId(new Date(ms))), { recursive: true }));
    const result = run(['BCIN-1'], root);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/already exists/);
  }, ONE_CALL_BUDGET_MS);

  it('exits 2 with usage when the key or run id is missing or unsafe', () => {
    expect(run([], root).status).toBe(2);
    expect(run(['../x'], root).status).toBe(2);
    expect(run(['BCIN-1', '../x'], root).status).toBe(2);
    expect(run(['BCIN-1', 'r1', 'extra'], root).status).toBe(2);
    expect(existsSync(join(root, 'output'))).toBe(false);
  }, FOUR_CALL_BUDGET_MS);
});

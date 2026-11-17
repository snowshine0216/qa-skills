import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SCRIPT = 'scripts/feature-dir.mjs';
// Each spawn may take up to NODE_TIMEOUT_MS; a test's budget covers all of its spawns.
const ONE_CALL_BUDGET_MS = 25000;
const TWO_CALL_BUDGET_MS = 45000;

const run = (args, mainRoot) => spawnSync(process.execPath, [SCRIPT, ...args], {
  cwd: SKILL_ROOT,
  encoding: 'utf8',
  env: { ...process.env, QA_SKILLS_MAIN_ROOT: mainRoot },
  timeout: NODE_TIMEOUT_MS,
});

const write = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

describe('feature-dir.mjs', () => {
  let root;
  let mainRoot;
  let clone;
  let canonical;

  beforeEach(() => {
    // realpath: the main-root resolver canonicalizes (/var -> /private/var on macOS).
    root = realpathSync(mkdtempSync(join(tmpdir(), 'qa-test-plan-feature-dir-')));
    mainRoot = join(root, 'main');
    clone = join(root, 'clone', 'output', 'qa-test-plan', 'BCIN-1');
    canonical = join(mainRoot, 'output', 'qa-test-plan', 'BCIN-1');
    mkdirSync(mainRoot, { recursive: true });
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('creates and prints the canonical folder under the main root', () => {
    const result = run(['BCIN-1'], mainRoot);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe(canonical);
    expect(existsSync(canonical)).toBe(true);
  }, ONE_CALL_BUDGET_MS);

  it('exits 2 with usage when the key is missing or unsafe', () => {
    expect(run([], mainRoot).status).toBe(2);
    expect(run(['../x'], mainRoot).status).toBe(2);
  }, TWO_CALL_BUDGET_MS);

  it('syncs a clone folder into the canonical folder', () => {
    write(join(clone, 'test-plan.md'), 'plan');
    write(join(clone, 'receipts', 'r.json'), '{}');
    const result = run(['BCIN-1', '--sync-from', clone], mainRoot);
    expect(result.status).toBe(0);
    expect(readFileSync(join(canonical, 'test-plan.md'), 'utf8')).toBe('plan');
    expect(readFileSync(join(canonical, 'receipts', 'r.json'), 'utf8')).toBe('{}');
    expect(result.stdout).toContain(canonical);
  }, ONE_CALL_BUDGET_MS);

  it('refuses the whole sync when a frozen draft differs, copying nothing', () => {
    write(join(canonical, 'draft.frozen.md'), 'first freeze');
    write(join(clone, 'draft.frozen.md'), 'other freeze');
    write(join(clone, 'test-plan.md'), 'plan');
    const result = run(['BCIN-1', '--sync-from', clone], mainRoot);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('draft.frozen.md');
    expect(existsSync(join(canonical, 'test-plan.md'))).toBe(false);
  }, ONE_CALL_BUDGET_MS);

  it('seeds a clone folder from the canonical plan without clobbering local edits', () => {
    write(join(canonical, 'test-plan.md'), 'canonical');
    write(join(canonical, 'briefing.md'), 'brief');
    const seeded = run(['BCIN-1', '--seed-to', clone], mainRoot);
    expect(seeded.status).toBe(0);
    expect(readFileSync(join(clone, 'briefing.md'), 'utf8')).toBe('brief');

    write(join(clone, 'test-plan.md'), 'local edit');
    expect(run(['BCIN-1', '--seed-to', clone], mainRoot).status).toBe(1);
    expect(readFileSync(join(clone, 'test-plan.md'), 'utf8')).toBe('local edit');
  }, TWO_CALL_BUDGET_MS);

  it('refuses to sync the canonical folder onto itself, including through a symlink', () => {
    mkdirSync(canonical, { recursive: true });
    const link = join(root, 'link');
    symlinkSync(canonical, link);
    expect(run(['BCIN-1', '--sync-from', canonical], mainRoot).status).toBe(2);
    expect(run(['BCIN-1', '--sync-from', link], mainRoot).status).toBe(2);
  }, TWO_CALL_BUDGET_MS);
});

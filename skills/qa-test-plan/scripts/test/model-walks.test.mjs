import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

// A run that dumps a TLC graph of the with-model fixture (B3 size, 44,002 states) costs what a
// check-model-coverage run costs: see MODEL_CHECK_TIMEOUT_MS in check-model-coverage.test.mjs.
const MODEL_CHECK_TIMEOUT_MS = 120000;

const skillRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const repoRoot = resolve(skillRoot, '../..');
const entry = join(skillRoot, 'scripts/model-walks.mjs');
const b3 = join(repoRoot, 'docs/plans/2026-11-24-formal-coverage-base-model/b3-bcin-152');
const withModel = join(skillRoot, 'scripts/test/contract/fixtures/with-model');
const runFast = (...args) => spawnSync(process.execPath, [entry, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
const runTlc = (...args) => spawnSync(process.execPath, [entry, ...args], { encoding: 'utf8', timeout: MODEL_CHECK_TIMEOUT_MS });
const hasTlc = Boolean(process.env.TLA2TOOLS)
  || spawnSync('mise', ['which', 'java', '--tool', 'java@temurin-25'], { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).status === 0;
const scratch = mkdtempSync(join(tmpdir(), 'model-walks-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
const copy = name => {
  const dir = join(scratch, name);
  cpSync(withModel, dir, { recursive: true });
  return dir;
};

describe('model-walks.mjs: usage and layout', () => {
  it('prints usage and exits 2 without a folder, on an unknown flag and on a bad --max-steps', () => {
    for (const args of [[], [withModel, '--bogus'], [withModel, '--max-steps', '0'], [withModel, '--max-steps']]) {
      const result = runFast(...args);
      expect(result.status, args.join(' ')).toBe(2);
      expect(result.stderr).toContain('Usage');
    }
  }, 85000);

  it('exits 2 on a folder with no feature module', () => {
    const empty = join(scratch, 'empty');
    mkdirSync(empty);
    const result = runFast(empty);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('no .tla module that EXTENDS a registered base');
  });

  it('exits 2 on a bare model folder, which has no feature folder to write into', () => {
    const result = runFast(b3);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('needs a feature folder');
  });

  it('exits 2 without model/coverage.md unless --all', () => {
    const dir = copy('no-coverage');
    rmSync(join(dir, 'model/coverage.md'));
    const result = runFast(dir);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('coverage.md');
  });
});

describe('model-walks.mjs on the with-model fixture', () => {
  it.skipIf(!hasTlc)('covers the case arrows and writes model/walks.md and formal/walks.json', () => {
    const dir = copy('cases');
    const result = runTlc(dir);
    expect(result.status, result.stdout + result.stderr).toBe(0);
    const summary = JSON.parse(result.stdout);
    expect(summary).toMatchObject({ ok: true, module: 'DerivedElementsOnBase', target: 'cases', targetArrows: 3, coveredArrows: 3, uncovered: 0 });
    const record = JSON.parse(readFileSync(join(dir, 'formal/walks.json'), 'utf8'));
    expect(record).toMatchObject({ schema: 'formal-walks/v1', target: 'cases', maxSteps: 12, targetArrows: 3, coveredArrows: 3 });
    expect(record.walks).toHaveLength(summary.walks);
    const cases = record.walks.flatMap(walk => walk.steps.map(step => step.case)).filter(Boolean);
    expect(new Set(cases)).toEqual(new Set(['TC-01', 'TC-02']));
    const text = readFileSync(join(dir, 'model/walks.md'), 'utf8');
    expect(text).toContain('# Model walks: DerivedElementsOnBase');
    expect(text).toContain('| TC-01 | W');
  }, 125000);

  it.skipIf(!hasTlc)('takes every arrow with --all under a step limit', () => {
    const dir = copy('all');
    const result = runTlc(dir, '--all', '--max-steps', '6');
    const summary = JSON.parse(result.stdout);
    expect(summary).toMatchObject({ target: 'all', targetArrows: 51, maxSteps: 6 });
    expect(summary.coveredArrows + summary.uncovered).toBe(51);
    expect(result.status).toBe(summary.uncovered === 0 ? 0 : 1);
    expect(existsSync(join(dir, 'formal/walks.json'))).toBe(true);
  }, 125000);
});

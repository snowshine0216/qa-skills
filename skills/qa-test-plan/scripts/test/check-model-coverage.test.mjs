import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

// A check that runs TLC on B3 (44,002 states): measured 10.4s idle on 2026-11-24 (dump about 6s, parse and
// views about 4s). Its children are bash plus TLC, the class that amplifies up to 8.3x under 6x load
// (test-support/childTimeouts.mjs), about 86s; 120000 covers that. Tests that use it budget 125000.
const MODEL_CHECK_TIMEOUT_MS = 120000;

const skillRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const repoRoot = resolve(skillRoot, '../..');
const entry = join(skillRoot, 'scripts/check-model-coverage.mjs');
const b3 = join(repoRoot, 'docs/plans/2026-11-24-formal-coverage-base-model/b3-bcin-152');
const runFast = (...args) => spawnSync(process.execPath, [entry, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
const runTlc = (...args) => spawnSync(process.execPath, [entry, ...args], { encoding: 'utf8', timeout: MODEL_CHECK_TIMEOUT_MS });
const hasTlc = Boolean(process.env.TLA2TOOLS)
  || spawnSync('mise', ['which', 'java', '--tool', 'java@temurin-25'], { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).status === 0;
const scratch = mkdtempSync(join(tmpdir(), 'model-coverage-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe('check-model-coverage.mjs', () => {
  it('prints usage and exits 2 without a folder', () => {
    const result = runFast();
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Usage');
  });

  it('exits 2 on a folder with no feature module', () => {
    const empty = join(scratch, 'empty');
    mkdirSync(empty);
    const result = runFast(empty);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('no .tla module that EXTENDS a registered base (ReportWorkingInstance)');
  });

  it.skipIf(!hasTlc)('lists the B3 arrows as a coverage table skeleton', () => {
    const result = runTlc(b3, '--list');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('| From | Step | To | Covered by |');
    expect(result.stdout).toContain('| DE editor open over unsaved change executed | you click OK in the DE editor |');
  }, 125000);

  it.skipIf(!hasTlc)('accepts B3 with its coverage table', () => {
    const result = runTlc(b3);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.ok).toBe(true);
    expect(report.arrows).toBeGreaterThan(0);
    expect(report.casesChecked).toBe(false);
  }, 125000);

  it.skipIf(!hasTlc)('reports an arrow the table misses, in a <feature>/model layout', () => {
    const model = join(scratch, 'feature', 'model');
    cpSync(b3, model, { recursive: true });
    const table = readFileSync(join(model, 'coverage.md'), 'utf8').split('\n');
    const dropped = table.findIndex(line => line.includes('you click OK in the DE editor'));
    writeFileSync(join(model, 'coverage.md'), table.filter((_, k) => k !== dropped).join('\n'));
    const result = runTlc(join(scratch, 'feature'));
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.problems).toHaveLength(1);
    expect(report.problems[0]).toMatch(/^arrow not covered: .*you click OK in the DE editor/);
  }, 125000);
});

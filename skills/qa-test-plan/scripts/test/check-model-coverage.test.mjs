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
    expect(report.runsChecked).toBe(false);
  }, 125000);

  // In a <feature>/model layout the run records are checked too: B3 copied there has no formal/runs.jsonl.
  it.skipIf(!hasTlc)('reports an arrow the table misses, in a <feature>/model layout, and the missing run records', () => {
    const model = join(scratch, 'feature', 'model');
    cpSync(b3, model, { recursive: true });
    const table = readFileSync(join(model, 'coverage.md'), 'utf8').split('\n');
    const dropped = table.findIndex(line => line.includes('you click OK in the DE editor'));
    writeFileSync(join(model, 'coverage.md'), table.filter((_, k) => k !== dropped).join('\n'));
    const result = runTlc(join(scratch, 'feature'));
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.runsChecked).toBe(true);
    expect(report.problems).toHaveLength(3);
    expect(report.problems[0]).toMatch(/^arrow not covered: .*you click OK in the DE editor/);
    expect(report.problems.slice(1)).toEqual([
      'formal/runs.jsonl has no check run of DerivedElementsOnBase: run run-feature.sh on model/ (behavior-model.md step 4)',
      'no able-to-fail run broke a feature rule: break a copy of the module and run run-feature.sh --purpose able-to-fail --feature-dir <feature-dir> on it (behavior-model.md step 5)',
    ]);
  }, 125000);
});

// The with-model fixture is a full feature folder: model/ (B3 plus one feature rule), test-plan.md, and the
// formal/runs.jsonl pointers that run-feature.sh wrote for its check run and its able-to-fail run.
describe('check-model-coverage.mjs: Results table, able-to-fail and coverage.json', () => {
  const withModel = join(skillRoot, 'scripts/test/contract/fixtures/with-model');
  const copy = name => {
    const dir = join(scratch, name);
    cpSync(withModel, dir, { recursive: true });
    return dir;
  };
  const edit = (path, change) => writeFileSync(path, change(readFileSync(path, 'utf8')));

  it.skipIf(!hasTlc)('passes the with-model fixture and writes formal/coverage.json, with no secret from coverage.md', () => {
    const dir = copy('results-pass');
    edit(join(dir, 'model/coverage.md'), text => text.replace('Not tested: fixture; only the DE-creation arrows map to cases |',
      'Not tested: password=hunter2 see https://host.example/r?token=abc123token |'));
    const result = runTlc(dir);
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, arrows: 51, casesChecked: true, runsChecked: true, problems: [] });
    const text = readFileSync(join(dir, 'formal/coverage.json'), 'utf8');
    expect(JSON.parse(text)).toMatchObject({
      schema: 'formal-coverage/v1', arrows: 51, covered: 3, notTested: 48, unmapped: 0, casesUsed: ['TC-01', 'TC-02'], exit: 0,
    });
    expect(JSON.parse(text).graphStates).toBeGreaterThan(0);
    for (const secret of ['hunter2', 'abc123token', 'host.example', scratch]) expect(text).not.toContain(secret);
  }, 125000);

  it.skipIf(!hasTlc)('fails when the Results table drops a broken rule, and passes when the row is restored', () => {
    const dir = copy('results-drop');
    const path = join(dir, 'model/coverage.md');
    const original = readFileSync(path, 'utf8');
    writeFileSync(path, original.replace('| INV_ASK | base-rule | BG-10 |\n', ''));
    const dropped = runTlc(dir);
    expect(dropped.status).toBe(1);
    expect(JSON.parse(dropped.stdout).problems).toEqual([
      'coverage.md Results has no row for INV_ASK, which broke in the latest check run (2026-11-24T08:08:11.030Z)',
    ]);
    expect(JSON.parse(readFileSync(join(dir, 'formal/coverage.json'), 'utf8')).exit).toBe(1);
    writeFileSync(path, original);
    expect(runTlc(dir).status).toBe(0);
  }, 250000);

  // model/ac-map.md is optional; when it is there, its problems join the list (check-ac-map.test.mjs has the rest).
  it.skipIf(!hasTlc)('adds the problems of model/ac-map.md when it exists', () => {
    const dir = copy('ac-map');
    writeFileSync(join(dir, 'model/ac-map.md'), ['Source: fixture spec §1, AC1..AC2', '',
      '| AC | Text (short) | Maps to | Note |', '|---|---|---|---|', '| AC1 | the DE editor opens | YouOpenTheDEEditor | |', ''].join('\n'));
    const result = runTlc(dir);
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      acMapChecked: true, problems: ['AC2 is in the declared range AC1..AC2 (line 1) but has no row'],
    });
  }, 125000);

  it.skipIf(!hasTlc)('fails when no able-to-fail run broke a feature rule', () => {
    const dir = copy('results-no-atf');
    edit(join(dir, 'formal/runs.jsonl'), text => text.split('\n').filter(line => !line.includes('"able-to-fail"')).join('\n'));
    const result = runTlc(dir);
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout).problems).toEqual([
      'no able-to-fail run broke a feature rule: break a copy of the module and run run-feature.sh --purpose able-to-fail --feature-dir <feature-dir> on it (behavior-model.md step 5)',
    ]);
  }, 125000);
});

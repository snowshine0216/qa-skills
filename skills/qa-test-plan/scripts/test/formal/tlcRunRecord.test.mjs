// The formal-tlc-run/v1 record and its runs.jsonl pointer, built from real parsed outputs.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReport } from '../../lib/formal/parseReport.mjs';
import { parseTlcOut } from '../../lib/formal/parseTlcOut.mjs';
import { buildTlcRun, tlcRunPointer, validateTlcRun, validateTlcRunPointer } from '../../lib/formal/tlcRunRecord.mjs';

const read = (name, file) => readFileSync(new URL(`fixtures/tlc/${name}/${file}`, import.meta.url), 'utf8');
const parsed = name => ({ tlcOut: parseTlcOut(read(name, 'tlc.out')), report: parseReport(read(name, 'report.md')) });
const START = Date.parse('2026-11-24T15:40:48.000Z');
const base = {
  surface: 'report-editor', module: 'DerivedElementsOnBase', cfg: 'DerivedElementsOnBase.cfg', purpose: 'check',
  featureDir: 'output/qa-test-plan/DEMO-152', startedAtMs: START, endedAtMs: START + 10400, exit: 1,
};

describe('buildTlcRun', () => {
  it('builds the B3 record: counts from tlc.out, rules from report.md, reach targets apart', () => {
    const record = buildTlcRun({ ...base, ...parsed('b3') });
    expect(record).toEqual({
      schema: 'formal-tlc-run/v1',
      surface: 'report-editor', module: 'DerivedElementsOnBase', cfg: 'DerivedElementsOnBase.cfg', purpose: 'check',
      featureDir: 'output/qa-test-plan/DEMO-152',
      startedAt: '2026-11-24T15:40:48.000Z', endedAt: '2026-11-24T15:40:58.400Z', wallMs: 10400, exit: 1,
      statesGenerated: 37, distinctStates: 24, depth: 4, countsReason: null,
      rulesHeld: ['TypeOK', 'INV_LIVE', 'INV_CONSUME', 'INV_DE_CONSUME'],
      rulesBroken: [{ name: 'INV_NOLOSS', steps: 3 }, { name: 'INV_ASK', steps: 3 }],
      reach: [{ name: 'REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE', steps: 5 }, { name: 'REACH_DE_AFTER_EXECUTED_TEMPLATE_EDIT', steps: 5 }],
      deadlock: false,
      rulesNotChecked: [],
      featureRulesBroken: null,
    });
    expect(Object.isFrozen(record)).toBe(true);
    expect(validateTlcRun(record)).toEqual([]);
  });

  it('builds the base record with a null feature folder', () => {
    const record = buildTlcRun({ ...base, ...parsed('base'), module: 'ReportWorkingInstance', cfg: 'ReportWorkingInstance.cfg', purpose: 'base', featureDir: null });
    expect(record).toMatchObject({ purpose: 'base', featureDir: null, statesGenerated: 36, distinctStates: 23, depth: 4,
      rulesBroken: [{ name: 'INV_NOLOSS', steps: 3 }, { name: 'INV_ASK', steps: 3 }], reach: [], deadlock: false });
    expect(validateTlcRun(record)).toEqual([]);
  });

  it('keeps feature rules among the broken rules and states an unchecked deadlock as null (c1)', () => {
    const record = buildTlcRun({ ...base, ...parsed('c1'), module: 'Feature', cfg: 'Feature.cfg' });
    expect(record.rulesBroken.map(r => r.name)).toEqual(['INV_NOLOSS', 'INV_ASK', 'INV_F9', 'INV_F2', 'INV_F4']);
    expect(record.deadlock).toBeNull();
    expect(record.rulesNotChecked).toContain('INV_F10');
    expect(record.rulesNotChecked).not.toContain('NoDeadlock');
  });

  it('builds the able-to-fail record: the feature rule breaks in 1 step', () => {
    const record = buildTlcRun({ ...base, ...parsed('able-to-fail'), purpose: 'able-to-fail' });
    expect(record).toMatchObject({ statesGenerated: 4, distinctStates: 4, depth: 2, deadlock: false });
    expect(record.rulesBroken).toEqual([
      { name: 'INV_DE_MODAL_IN_AUTHORING', steps: 1 }, { name: 'INV_NOLOSS', steps: 3 }, { name: 'INV_ASK', steps: 3 },
    ]);
  });

  it('states a broken deadlock check as true and keeps it out of the broken rules', () => {
    const report = { breaks: [{ name: 'NoDeadlock', steps: 2 }], held: ['TypeOK'], notChecked: [] };
    const record = buildTlcRun({ ...base, ...parsed('b3'), report });
    expect(record.deadlock).toBe(true);
    expect(record.rulesBroken).toEqual([]);
  });

  it('gives null counts and rules, never zero, when the outputs are missing; the exit is still set', () => {
    const record = buildTlcRun({ ...base, tlcOut: parseTlcOut(null), report: parseReport(null), exit: 255 });
    expect(record).toMatchObject({
      exit: 255, statesGenerated: null, distinctStates: null, depth: null, countsReason: 'tlc.out is missing',
      rulesHeld: null, rulesBroken: null, reach: null, deadlock: null, rulesNotChecked: null,
    });
    expect(validateTlcRun(record)).toEqual([]);
  });

  it('gives a null wall time when a clock is missing', () => {
    expect(buildTlcRun({ ...base, ...parsed('b3'), startedAtMs: null })).toMatchObject({ startedAt: null, wallMs: null });
  });
});

describe('featureRulesBroken: the broken rules that are not base cfg INVARIANTs', () => {
  const baseRules = ['TypeOK', 'INV_LIVE', 'INV_NOLOSS', 'INV_ASK', 'INV_CONSUME'];

  it('drops the base rules from the broken rules of c1, keeping steps', () => {
    const record = buildTlcRun({ ...base, ...parsed('c1'), baseRules });
    expect(record.featureRulesBroken.map(r => r.name)).toEqual(['INV_F9', 'INV_F2', 'INV_F4']);
    expect(record.featureRulesBroken.every(r => record.rulesBroken.some(b => b.name === r.name && b.steps === r.steps))).toBe(true);
    expect(validateTlcRun(record)).toEqual([]);
  });

  it('is the feature rule of the able-to-fail copy, and empty when only base rules broke (B3 check)', () => {
    expect(buildTlcRun({ ...base, ...parsed('able-to-fail'), purpose: 'able-to-fail', baseRules }).featureRulesBroken)
      .toEqual([{ name: 'INV_DE_MODAL_IN_AUTHORING', steps: 1 }]);
    expect(buildTlcRun({ ...base, ...parsed('b3'), baseRules }).featureRulesBroken).toEqual([]);
  });

  it('is null, never a guess, when the base rules are unknown or the report is missing', () => {
    expect(buildTlcRun({ ...base, ...parsed('c1') }).featureRulesBroken).toBeNull();
    expect(buildTlcRun({ ...base, ...parsed('c1'), baseRules: null }).featureRulesBroken).toBeNull();
    expect(buildTlcRun({ ...base, tlcOut: parseTlcOut(null), report: parseReport(null), baseRules }).featureRulesBroken).toBeNull();
  });

  it('is required in a new record and must list rules with steps', () => {
    const good = buildTlcRun({ ...base, ...parsed('c1'), baseRules });
    const { featureRulesBroken, ...older } = good;
    expect(featureRulesBroken).toBeDefined();
    expect(validateTlcRun(older)).toEqual(['featureRulesBroken must list rules with steps, or be null']);
    expect(validateTlcRun({ ...good, featureRulesBroken: ['INV_F9'] })).toEqual(['featureRulesBroken must list rules with steps, or be null']);
  });
});

describe('validateTlcRun', () => {
  const good = buildTlcRun({ ...base, ...parsed('b3') });
  it('rejects a bad purpose, a missing schema and a zero standing in for an unknown', () => {
    expect(validateTlcRun({ ...good, purpose: 'probe' })).toEqual(['purpose must be check, able-to-fail or base']);
    expect(validateTlcRun({ ...good, schema: 'x' })).toEqual(['schema must be formal-tlc-run/v1']);
    expect(validateTlcRun({ ...good, distinctStates: -1 })).toEqual(['distinctStates must be a count or null']);
    expect(validateTlcRun({ ...good, rulesBroken: [{ name: 'a b', steps: 1 }] })).toEqual(['rulesBroken has a bad entry']);
  });

  it('rejects an absolute feature folder (a local path)', () => {
    expect(validateTlcRun({ ...good, featureDir: '/Users/someone/plan' })).toEqual(['featureDir must be relative or null']);
  });
});

describe('tlcRunPointer', () => {
  it('points at the run and carries what the coverage check needs', () => {
    const record = buildTlcRun({ ...base, ...parsed('b3') });
    const pointer = tlcRunPointer(record, 'output/qa-test-plan/models/DerivedElementsOnBase/20261124T154048Z-DerivedElementsOnBase/run.json');
    expect(pointer).toEqual({
      schema: 'formal-tlc-run-pointer/v1',
      run: 'output/qa-test-plan/models/DerivedElementsOnBase/20261124T154048Z-DerivedElementsOnBase/run.json',
      purpose: 'check', module: 'DerivedElementsOnBase', cfg: 'DerivedElementsOnBase.cfg',
      endedAt: '2026-11-24T15:40:58.400Z', exit: 1,
      rulesBroken: record.rulesBroken, featureRulesBroken: null, reach: record.reach, deadlock: false,
    });
    expect(validateTlcRunPointer(pointer)).toEqual([]);
    expect(validateTlcRunPointer({ ...pointer, run: '/Users/x/run.json' })).toEqual(['run must be relative or null']);
  });

  it('carries featureRulesBroken; an older line without it still validates, a bad one does not', () => {
    const record = buildTlcRun({ ...base, ...parsed('able-to-fail'), purpose: 'able-to-fail', baseRules: ['INV_NOLOSS', 'INV_ASK'] });
    const pointer = tlcRunPointer(record, null);
    expect(pointer.featureRulesBroken).toEqual([{ name: 'INV_DE_MODAL_IN_AUTHORING', steps: 1 }]);
    const { featureRulesBroken, ...older } = pointer;
    expect(featureRulesBroken).toBeDefined();
    expect(validateTlcRunPointer(older)).toEqual([]);
    expect(validateTlcRunPointer({ ...pointer, featureRulesBroken: 'INV_X' })).toEqual(['featureRulesBroken must list rules with steps, or be null']);
  });
});

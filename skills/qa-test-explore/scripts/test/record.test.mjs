// qa-test-explore-run/v1: the summary.json of one invocation, its validator, the stop rule and the candidates.
import { describe, expect, it } from 'vitest';
import { RUN_SCHEMA, buildRecord, candidatesOf, stopReasonOf, validateRecord } from '../lib/record.mjs';

const HEX = 'a'.repeat(32);
const HEX2 = 'b'.repeat(32);
const cleanSafety = {
  gate: 'allowed-bypass', changedOutsideRunFolder: 0, inventoryIdentical: true, runFolderDeleted: true,
  sessionsLeft: 0, chromeLeft: false, passwordHits: 0, emptyPasswordAccounts: 0,
};
const parts = {
  runId: '20261127-101500', key: 'BCIN-1234', startedAt: '2026-11-27T10:15:00Z', endedAt: '2026-11-27T11:40:00.5Z',
  inputs: { source: 'run', runDir: 'output/qa-test-run/BCIN-1234/runs/R1', envId: 'tec-l-1183620', envUrl: 'https://env.example/MicroStrategyLibrary', build: '11.5.0100', projectId: HEX },
  account: { prefix: 'qa_explore', gate: 'allowed-bypass', bypass: [3, 47] },
  profile: { surface: 'report-editor', version: '1' },
  save: true,
  runs: [{ n: 1, objectId: HEX, copyId: HEX2, minutes: 10, outDir: 'output/qa-test-explore/BCIN-1234/R/run-1', exit: 0, stop: null, classes: 2 }],
  classes: [
    { id: 'c1', property: 'unitsKeptAfterSave', item: 'Revenue', run: 1, first: 12, known: null },
    { id: 'c2', property: 'noConsoleErrors', item: null, run: 1, first: 40, known: { id: 'K1', kind: 'noise', ref: 'known/tec-l-1183620.json' } },
  ],
  replays: [{ classId: 'c1', label: 'CONFIRMED (auto-reduced)', outDir: 'output/qa-test-explore/BCIN-1234/R/replay-c1', minutes: 35 }],
  deferred: [],
  liveMinutes: 55, agentCostUsd: null,
  safety: cleanSafety,
  status: 'ok', stopReason: null, postflightErrors: [],
};
const good = buildRecord(parts);
const withChange = change => ({ ...good, ...change });

describe('buildRecord', () => {
  it('builds a frozen record with the schema id and every field', () => {
    expect(RUN_SCHEMA).toBe('qa-test-explore-run/v1');
    expect(good).toEqual({ schema: RUN_SCHEMA, ...parts });
    expect(Object.isFrozen(good)).toBe(true);
  });

  it('fills the nullable and list fields when they are left out', () => {
    const { key, agentCostUsd, stopReason, runs, classes, replays, deferred, postflightErrors, ...rest } = parts;
    const record = buildRecord(rest);
    expect(record).toMatchObject({ key: null, agentCostUsd: null, stopReason: null, runs: [], classes: [], replays: [], deferred: [], postflightErrors: [] });
  });

  it('does not share its lists with the parts passed in', () => {
    const record = buildRecord(parts);
    expect(record.runs).not.toBe(parts.runs);
    expect(record.safety).not.toBe(parts.safety);
  });
});

describe('validateRecord', () => {
  it('accepts a good record', () => {
    expect(validateRecord(good)).toEqual([]);
  });

  it('accepts a stopped record with failed safety and a reason', () => {
    const safety = { ...cleanSafety, passwordHits: 1 };
    expect(validateRecord(withChange({ safety, status: 'stopped', stopReason: stopReasonOf(safety) }))).toEqual([]);
  });

  it.each([
    ['schema', { schema: 'qa-test-explore-run/v0' }, 'schema must be qa-test-explore-run/v1'],
    ['runId', { runId: '' }, 'runId must be text'],
    ['key', { key: 7 }, 'key must be text or null'],
    ['times', { startedAt: '2026-11-27 10:15' }, 'startedAt and endedAt must be ISO UTC times or null'],
    ['source', { inputs: { ...parts.inputs, source: 'jira' } }, 'inputs.source must be run or flags'],
    ['runDir', { inputs: { ...parts.inputs, runDir: '/Users/someone/output' } }, 'inputs.runDir must be a relative path or null'],
    ['envId', { inputs: { ...parts.inputs, envId: '' } }, 'inputs.envId must be text'],
    ['envUrl/build', { inputs: { ...parts.inputs, build: 11 } }, 'inputs.envUrl and inputs.build must be text or null'],
    ['projectId', { inputs: { ...parts.inputs, projectId: 'ABC' } }, 'inputs.projectId must be a 32-hex id or null'],
    ['account', { account: { ...parts.account, bypass: ['x'] } }, 'account must be { prefix, gate: pass|allowed-bypass, bypass: [privilege numbers] }'],
    ['profile', { profile: { surface: 'dashboard', version: '1' } }, 'profile must be { surface: report-editor, version }'],
    ['save', { save: 'yes' }, 'save must be true or false'],
    ['runs', { runs: [{ ...parts.runs[0], objectId: 'nope' }] }, 'runs has a bad entry'],
    ['classes', { classes: [{ ...parts.classes[0], known: { id: 'K', kind: 'bug', ref: null } }, parts.classes[1]] }, 'classes has a bad entry'],
    ['replays', { replays: [{ ...parts.replays[0], label: 'CONFIRMED (window)' }] }, 'replays has a bad entry'],
    ['replay reason', { replays: [{ ...parts.replays[0], reason: 7 }] }, 'replays has a bad entry'],
    ['deferred', { deferred: [{ classId: 'c1', reason: '' }] }, 'deferred has a bad entry'],
    ['liveMinutes', { liveMinutes: -1 }, 'liveMinutes must be a number >= 0'],
    ['agentCostUsd', { agentCostUsd: 'free' }, 'agentCostUsd must be a number >= 0 or null'],
    ['safety', { safety: { ...cleanSafety, sessionsLeft: -1 } }, 'safety has a bad field'],
    ['status', { status: 'done' }, 'status must be ok, invalid or stopped'],
    ['stopReason', { status: 'invalid', stopReason: 3 }, 'stopReason must be text or null'],
    ['postflightErrors', { postflightErrors: ['sweep: x', ''] }, 'postflightErrors must be a list of text'],
  ])('rejects a bad %s', (_, change, message) => {
    expect(validateRecord(withChange(change))).toContain(message);
  });

  it('accepts a replay with a text reason or none', () => {
    expect(validateRecord(withChange({ replays: [{ ...parts.replays[0], label: 'INCONCLUSIVE', reason: 'live cap: replay stopped at its 30 min limit' }] }))).toEqual([]);
    expect(validateRecord(withChange({ replays: [{ ...parts.replays[0], reason: null }] }))).toEqual([]);
  });

  it('accepts a record written before postflightErrors existed (the field left out)', () => {
    const { postflightErrors, ...older } = good;
    expect(validateRecord(older)).toEqual([]);
  });

  it('rejects a safety gate that differs from the account gate', () => {
    expect(validateRecord(withChange({ safety: { ...cleanSafety, gate: 'pass' } }))).toContain('safety.gate must equal account.gate');
  });

  it('rejects a replay or deferred entry naming a class that does not exist', () => {
    const problems = validateRecord(withChange({ replays: [{ ...parts.replays[0], classId: 'c9' }], deferred: [{ classId: 'c8', reason: 'over the per-run class limit' }] }));
    expect(problems).toContain('replay classId c9 is not a class');
    expect(problems).toContain('deferred classId c8 is not a class');
  });

  it('rejects a replay of a known class', () => {
    expect(validateRecord(withChange({ replays: [{ ...parts.replays[0], classId: 'c2' }] }))).toContain('replay of known class c2');
  });

  it('rejects a stopped record without a stop reason', () => {
    expect(validateRecord(withChange({ status: 'stopped', stopReason: null }))).toContain('status stopped needs a stopReason');
  });

  it('rejects an ok record whose safety is not clean or not checked', () => {
    expect(validateRecord(withChange({ safety: { ...cleanSafety, chromeLeft: true } }))).toContain('status ok needs clean safety: Chrome left running');
    expect(validateRecord(withChange({ safety: { ...cleanSafety, inventoryIdentical: null } }))).toContain('status ok needs clean safety: not checked: inventoryIdentical');
  });

  it('reports problems in field order and does not throw on a bare object', () => {
    const problems = validateRecord({});
    expect(problems[0]).toBe('schema must be qa-test-explore-run/v1');
    expect(problems[1]).toBe('runId must be text');
  });
});

describe('stopReasonOf', () => {
  it('is null when every safety check is clean', () => {
    expect(stopReasonOf(cleanSafety)).toBeNull();
  });

  it.each([
    [{ changedOutsideRunFolder: 2 }, '2 objects changed outside the run folder'],
    [{ inventoryIdentical: false }, 'inventory outside the run folder changed'],
    [{ runFolderDeleted: false }, 'run folder not deleted'],
    [{ sessionsLeft: 1 }, '1 session left open'],
    [{ chromeLeft: true }, 'Chrome left running'],
    [{ passwordHits: 3 }, '3 password hits'],
    [{ sessionsLeft: null }, 'not checked: sessionsLeft'],
  ])('names the failed check %j', (change, reason) => {
    expect(stopReasonOf({ ...cleanSafety, ...change })).toBe(reason);
  });

  it('names the first failed check in order', () => {
    expect(stopReasonOf({ ...cleanSafety, passwordHits: 1, runFolderDeleted: false })).toBe('run folder not deleted');
  });

  it('treats missing safety as not checked', () => {
    expect(stopReasonOf(undefined)).toBe('not checked: changedOutsideRunFolder');
  });
});

describe('candidatesOf', () => {
  it('joins each confirmed replay with its class property and item', () => {
    expect(candidatesOf(good)).toEqual([{ ...parts.replays[0], property: 'unitsKeptAfterSave', item: 'Revenue' }]);
  });

  it('leaves out replays that are not confirmed', () => {
    const replays = [{ ...parts.replays[0], label: 'NOT_CONFIRMED (window)' }];
    expect(candidatesOf(withChange({ replays }))).toEqual([]);
  });
});

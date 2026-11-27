// Shared fixtures of the explore_run metrics tests: a valid qa-test-explore-run/v1 summary and session usage. Pure data.
import { buildRecord } from '../../lib/record.mjs';

const HEX = 'a'.repeat(32);
export const T = s => `2026-11-27T${s}.000Z`;
export const OPUS = 'claude-opus-5-5';
export const entry = (s, input, output = 0, model = OPUS) => ({ ts: T(s), model, input, output, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 });
export const interval = (s, ms) => ({ ts: T(s), ms });

const safety = {
  gate: 'allowed-bypass', changedOutsideRunFolder: 0, inventoryIdentical: true, runFolderDeleted: true,
  sessionsLeft: 0, chromeLeft: false, passwordHits: 0, emptyPasswordAccounts: 0,
};
const dir = 'output/qa-test-explore/BCIN-1234/20261127-101500';

export const summaryParts = {
  runId: '20261127-101500', key: 'BCIN-1234', startedAt: T('10:15:00'), endedAt: T('11:40:00'),
  inputs: { source: 'run', runDir: 'output/qa-test-run/BCIN-1234/runs/R1', envId: 'tec-l-1183620', envUrl: null, build: '11.5.0100', projectId: HEX },
  account: { prefix: 'qa_explore', gate: 'allowed-bypass', bypass: [3] },
  profile: { surface: 'report-editor', version: '3' },
  save: true,
  runs: [
    { n: 1, objectId: HEX, copyId: null, minutes: 10, outDir: `${dir}/run-1`, exit: 0, stop: null, classes: 2 },
    { n: 2, objectId: HEX, copyId: null, minutes: 10, outDir: `${dir}/run-2`, exit: 0, stop: null, classes: 1 },
  ],
  classes: [
    { id: 'c1', property: 'unitsKeptAfterSave', item: 'Revenue', run: 1, first: 12, known: null },
    { id: 'c2', property: 'noConsoleErrors', item: null, run: 1, first: 40, known: { id: 'K1', kind: 'noise', ref: null } },
    { id: 'c3', property: 'noUncaughtExceptions', item: 'boom', run: 2, first: 7, known: null },
  ],
  replays: [
    { classId: 'c1', label: 'CONFIRMED (auto-reduced)', outDir: `${dir}/replay-1`, minutes: 20 },
    { classId: 'c3', label: 'INCONCLUSIVE', outDir: `${dir}/replay-2`, minutes: 15 },
  ],
  deferred: [{ classId: 'c2', reason: 'known' }],
  liveMinutes: 55.4, agentCostUsd: null, safety, status: 'ok', stopReason: null,
};
export const summary = buildRecord(summaryParts);

export const triage = {
  schema: 'qa-test-explore-triage/v1', runId: summary.runId,
  entries: [
    { classId: 'c1', property: 'unitsKeptAfterSave', item: 'Revenue', verdict: 'real', scripted: 'new', ref: 'BCIN-9' },
    { classId: 'c3', property: 'noUncaughtExceptions', item: 'boom', verdict: 'real', scripted: 'found', ref: null },
    { classId: 'c2', property: 'noConsoleErrors', item: null, verdict: 'noise', scripted: 'new', ref: null },
  ],
};

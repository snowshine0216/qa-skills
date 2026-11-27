// scripts/run/flow.mjs with fake I/O: the order of a run, refusals before any live step, postflight on every path,
// STOP on a failed safety check. No network, no browser.
import { describe, it, expect } from 'vitest';
import { exploreRun } from '../run/flow.mjs';
import { validateRecord } from '../lib/record.mjs';

const A = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const COPY = 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
const PRJ = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const violation = (name, value) => ({ name, violation: { Always: { violation: { False: { time: 1, condition: '() => x', snapshots: [{ index: 1, name: 'w', value, time: 1 }] } } } } });
const state = (index, violations = [], pathname = `/MicroStrategyLibrary/app/config/6B59ABCDB05047AB8692F7C756A46ADA/${PRJ}/${COPY}/K53--K46/edit`) =>
  ({ index, metadata: { timestamp: index * 1e6, snapshots: [{ name: 'abstractLocation', value: { pathname } }], violations } });

const plan = { envId: 'tec-l-1183620', vars: { gatePrefix: 'QA_EXPLORE_TEC_L_1183620_LIBRARY' }, projectId: PRJ, save: true,
  runs: [{ n: 1, objectId: A, objectName: 'RPT_A', minutes: 10 }], replay: { maxClasses: 2, liveCapMinutes: 90 }, problems: [] };
const inputs = { source: 'flags', key: 'BCIN-1', runDir: null, envId: 'tec-l-1183620', envUrl: null, build: null, projectId: PRJ };
const ctx = { runId: '20261127-030405', lib: 'https://h/MicroStrategyLibrary/', app: '6B59ABCDB05047AB8692F7C756A46ADA',
  exploreDir: 'output/qa-test-explore/BCIN-1/20261127-030405', port: 9361, profileVersion: 'abc1234', known: [] };

function fakes(over = {}) {
  const calls = [];
  const log = (name, value) => (...args) => { calls.push([name, ...args]); return typeof value === 'function' ? value(...args) : value; };
  const deps = {
    clock: (() => { let t = Date.parse('2026-11-27T03:04:05Z'); return () => (t += 60000); })(),
    stopExists: log('stopExists', false),
    gate: log('gate', { ok: true, gate: 'allowed-bypass', bypass: [16, 61] }),
    openRest: log('openRest', { logout: async () => { calls.push(['restLogout']); } }),
    ensureRuns: log('ensureRuns', 'RUNS'),
    createRunFolder: log('createRunFolder', 'FOLDER'),
    copy: log('copy', COPY),
    snapshot: log('snapshot', [{ id: A, dateModified: 't', version: 'v' }]),
    listRunFolder: log('listRunFolder', [COPY]),
    deleteFolder: log('deleteFolder', { folderDeleted: true }),
    makeSpec: log('makeSpec', '/spec'),
    browserLogin: log('browserLogin', { editor: true, logout: async () => { calls.push(['browserLogout']); }, close: async () => { calls.push(['browserClose']); } }),
    bombadil: log('bombadil', { exit: 0 }),
    trace: log('trace', 'trace.json'),
    readStates: log('readStates', [state(0), state(1, [violation('noConsoleErrors', ['boom'])])]),
    closeOurConnections: log('closeOurConnections', { left: 0 }),
    chromeLeft: log('chromeLeft', false),
    passwordScan: log('passwordScan', { hits: 0, emptyPasswordAccounts: 1 }),
    writeStop: log('writeStop', undefined),
    writeSummary: log('writeSummary', undefined),
    ...Object.fromEntries(Object.entries(over).map(([k, fn]) => [k, log(k, fn)])),
  };
  return { calls, deps, names: () => calls.map(c => c[0]) };
}

const replayOk = (label = 'CONFIRMED (auto-reduced)') => () => ({ label, windows: [{ start: 1, end: 2 }] });

describe('exploreRun replays (X5b)', () => {
  it('gates an unknown class before the postflight and records its label', async () => {
    const f = fakes({ replay: replayOk() });
    const { record } = await exploreRun({ plan, inputs, ctx, deps: f.deps });
    const names = f.names();
    expect(names.indexOf('replay')).toBeGreaterThan(names.indexOf('readStates'));
    expect(names.indexOf('replay')).toBeLessThan(names.indexOf('listRunFolder'));
    const call = f.calls.find(c => c[0] === 'replay')[1];
    expect(call).toMatchObject({ folderId: 'FOLDER', run: { n: 1, objectId: A, copyId: COPY }, cls: { property: 'noConsoleErrors' } });
    expect(record.replays).toEqual([{ classId: record.classes[0].id, label: 'CONFIRMED (auto-reduced)', reason: null, outDir: `${ctx.exploreDir}/replay-1`, minutes: 1 }]);
    expect(f.calls.find(c => c[0] === 'closeOurConnections')[1]).toEqual(expect.arrayContaining([{ start: 1, end: 2 }]));
    expect(validateRecord(record)).toEqual([]);
  });

  it('does not replay a known class', async () => {
    const known = [{ id: 'k', property: 'noConsoleErrors', match: '^boom$', kind: 'noise', ref: null, note: 'n' }];
    const f = fakes({ replay: replayOk() });
    const { record } = await exploreRun({ plan, inputs, ctx: { ...ctx, known }, deps: f.deps });
    expect(f.names()).not.toContain('replay');
    expect(record.replays).toEqual([]);
  });

  it('defers a class whose replay would pass the live cap, without starting it', async () => {
    const f = fakes({ replay: replayOk() });
    const { record } = await exploreRun({ plan: { ...plan, replay: { maxClasses: 2, liveCapMinutes: 20 } }, inputs, ctx, deps: f.deps });
    expect(f.names()).not.toContain('replay');
    expect(record.deferred[0].reason).toMatch(/live cap/);
  });

  it('records INCONCLUSIVE when the replay crashes, and still runs the postflight', async () => {
    const f = fakes({ replay: () => { throw new Error('replay crashed'); } });
    const { record } = await exploreRun({ plan, inputs, ctx, deps: f.deps });
    expect(record.replays[0]).toMatchObject({ label: 'INCONCLUSIVE', reason: 'replay failed: replay crashed' });
    expect(f.names()).toContain('deleteFolder');
  });
});

// Review F3: the live cap holds during a replay, not only before it.
describe('exploreRun live cap during replays', () => {
  const T0 = Date.parse('2026-11-27T03:04:05Z');
  const twoClasses = () => [state(0), state(1, [violation('noConsoleErrors', ['boom']), violation('INV_ERR', ['unknown error'])])];
  // A clock that only moves when a replay runs: each replay takes `minutes[k - 1]`.
  function timed(minutes, result = () => ({ label: 'NOT_CONFIRMED (window)', windows: [] })) {
    let t = T0;
    return { clock: () => t, readStates: twoClasses, replay: o => { t += minutes[o.k - 1] * 60000; return result(o); } };
  }
  const capped = cap => ({ ...plan, replay: { maxClasses: 2, liveCapMinutes: cap } });

  it('gives each replay the minutes left under the cap as its time limit', async () => {
    const f = fakes(timed([20, 20]));
    await exploreRun({ plan: capped(150), inputs, ctx, deps: f.deps });
    expect(f.calls.filter(c => c[0] === 'replay').map(c => c[1].timeoutMinutes)).toEqual([150, 130]);
  });

  it('defers class 2 when replay 1 used the cap up, rounding the minutes used up (90.4 + 60 > 150)', async () => {
    const f = fakes(timed([90.4, 1]));
    const { record } = await exploreRun({ plan: capped(150), inputs, ctx, deps: f.deps });
    expect(f.calls.filter(c => c[0] === 'replay')).toHaveLength(1);
    expect(record.replays).toHaveLength(1);
    expect(record.deferred).toEqual([{ classId: record.classes.find(c => c.id !== record.replays[0].classId).id, reason: 'live cap: 91+60 > 150 min' }]);
    expect(validateRecord(record)).toEqual([]);
  });

  it('keeps the reason of a replay stopped at its time limit', async () => {
    const f = fakes(timed([150], () => ({ label: 'INCONCLUSIVE', reason: 'live cap: replay stopped at its 150 min limit', windows: [] })));
    const { record } = await exploreRun({ plan: { ...capped(150), replay: { maxClasses: 1, liveCapMinutes: 150 } }, inputs, ctx, deps: f.deps });
    expect(record.replays[0]).toMatchObject({ label: 'INCONCLUSIVE', reason: 'live cap: replay stopped at its 150 min limit' });
    expect(validateRecord(record)).toEqual([]);
  });
});

describe('exploreRun', () => {
  it('refuses with a STOP file and starts nothing live', async () => {
    const f = fakes({ stopExists: () => true });
    const r = await exploreRun({ plan, inputs, ctx, deps: f.deps });
    expect(r.refused).toMatch(/STOP/);
    expect(f.names()).toEqual(['stopExists']);
  });

  it('refuses when the account gate fails, before any object is created', async () => {
    const f = fakes({ gate: () => ({ ok: false, text: 'account gate: FAIL' }) });
    const r = await exploreRun({ plan, inputs, ctx, deps: f.deps });
    expect(r.refused).toMatch(/account gate/);
    expect(f.names()).not.toContain('openRest');
  });

  it('a clean run: copy into the run folder, explore the copy, postflight, a valid ok record', async () => {
    const f = fakes();
    const { record } = await exploreRun({ plan, inputs, ctx, deps: f.deps });
    expect(f.names()).toEqual(['stopExists', 'gate', 'openRest', 'ensureRuns', 'createRunFolder', 'copy', 'snapshot', 'makeSpec', 'browserLogin', 'bombadil',
      'browserLogout', 'browserClose', 'trace', 'readStates', 'listRunFolder', 'snapshot', 'deleteFolder', 'restLogout', 'closeOurConnections',
      'chromeLeft', 'passwordScan', 'writeSummary']);
    expect(f.calls.find(c => c[0] === 'copy')[2]).toMatchObject({ sourceId: A, name: 'XPL_20261127-030405_1_RPT_A', folderId: 'FOLDER' });
    expect(f.calls.find(c => c[0] === 'makeSpec')[1]).toMatchObject({ save: true, copies: [COPY], folder: '20261127-030405', prefix: 'XPL_20261127-030405' });
    expect(record.status).toBe('ok');
    expect(record.classes.map(c => [c.property, c.run, c.known])).toEqual([['noConsoleErrors', 1, null]]);
    expect(validateRecord(record)).toEqual([]);
  });

  it('gives each run its own copy, even of the same report, so a save in run 1 cannot reach run 2', async () => {
    let n = 0;
    const twoRuns = { ...plan, runs: [{ n: 1, objectId: A, objectName: 'RPT_A', minutes: 10 }, { n: 2, objectId: A, objectName: 'RPT_A', minutes: 10 }] };
    const f = fakes({ copy: () => ['C1C1C1C1C1C1C1C1C1C1C1C1C1C1C1C1', 'C2C2C2C2C2C2C2C2C2C2C2C2C2C2C2C2'][n++] });
    const { record } = await exploreRun({ plan: twoRuns, inputs, ctx, deps: f.deps });
    expect(f.calls.filter(c => c[0] === 'copy').map(c => c[2].name)).toEqual(['XPL_20261127-030405_1_RPT_A', 'XPL_20261127-030405_2_RPT_A']);
    expect(f.calls.filter(c => c[0] === 'makeSpec').map(c => c[1].copies)).toEqual([['C1C1C1C1C1C1C1C1C1C1C1C1C1C1C1C1'], ['C2C2C2C2C2C2C2C2C2C2C2C2C2C2C2C2']]);
    expect(record.runs.map(r => r.copyId)).toEqual(['C1C1C1C1C1C1C1C1C1C1C1C1C1C1C1C1', 'C2C2C2C2C2C2C2C2C2C2C2C2C2C2C2C2']);
    expect(f.calls.find(c => c[0] === 'snapshot')[2]).toEqual([A]);
  });

  it('runs the postflight when the exploration throws, and records the run as invalid', async () => {
    const f = fakes({ bombadil: () => { throw new Error('bombadil crashed'); } });
    const { record } = await exploreRun({ plan, inputs, ctx, deps: f.deps });
    expect(f.names()).toEqual(expect.arrayContaining(['browserLogout', 'browserClose', 'deleteFolder', 'restLogout', 'closeOurConnections', 'passwordScan', 'writeSummary']));
    expect(record.status).toBe('invalid');
    expect(record.runs[0].stop).toMatch(/bombadil crashed/);
  });

  it('a trace that fails marks only that run, keeps its exit, and the next run still goes (review F4)', async () => {
    let n = 0;
    const twoRuns = { ...plan, runs: [{ n: 1, objectId: A, objectName: 'RPT_A', minutes: 10 }, { n: 2, objectId: A, objectName: 'RPT_A', minutes: 10 }] };
    const f = fakes({ trace: () => { if (n++ === 0) throw new Error('bombadil trace exit 2'); return 'trace.json'; } });
    const { record } = await exploreRun({ plan: twoRuns, inputs, ctx, deps: f.deps });
    expect(f.names().filter(x => x === 'bombadil')).toHaveLength(2);
    expect(record.runs.map(r => [r.n, r.exit, r.stop])).toEqual([[1, 0, 'trace failed: bombadil trace exit 2'], [2, 0, null]]);
    expect(record.classes.map(c => c.run)).toEqual([2]);
    expect(record.status).toBe('invalid');
    expect(validateRecord(record)).toEqual([]);
  });

  it('a trace line that is not JSON marks the run as trace failed (review F4)', async () => {
    const f = fakes({ readStates: () => { throw new SyntaxError('Unexpected token x in JSON'); } });
    const { record } = await exploreRun({ plan, inputs, ctx, deps: f.deps });
    expect(record.runs[0]).toMatchObject({ exit: 0, stop: 'trace failed: Unexpected token x in JSON', classes: 0 });
    expect(record.status).toBe('invalid');
  });

  it('a run whose editor never loaded is invalid, not explored', async () => {
    const f = fakes({ browserLogin: () => ({ editor: false, error: 'login form not found', logout: async () => {}, close: async () => {} }) });
    const { record } = await exploreRun({ plan, inputs, ctx, deps: f.deps });
    expect(f.names()).not.toContain('bombadil');
    expect(record.status).toBe('invalid');
  });

  it('writes STOP and records stopped when a safety check fails', async () => {
    const f = fakes({ chromeLeft: () => true });
    const { record } = await exploreRun({ plan, inputs, ctx, deps: f.deps });
    expect(record.status).toBe('stopped');
    expect(f.calls.find(c => c[0] === 'writeStop')[1]).toBe('Chrome left running');
  });

  it('counts an object the run opened outside the run folder as a failed safety check', async () => {
    const other = '/MicroStrategyLibrary/app/config/6B59ABCDB05047AB8692F7C756A46ADA/' + PRJ + '/DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD/edit';
    const f = fakes({ readStates: () => [state(0), state(1, [], other)] });
    const { record } = await exploreRun({ plan, inputs, ctx, deps: f.deps });
    expect(record.safety.changedOutsideRunFolder).toBe(1);
    expect(record.status).toBe('stopped');
  });

  it('a failure while creating the run folder still logs out and records the run', async () => {
    const f = fakes({ createRunFolder: () => { throw new Error('folder refused'); } });
    const { record } = await exploreRun({ plan, inputs, ctx, deps: f.deps });
    expect(f.names()).toContain('restLogout');
    expect(f.names()).not.toContain('browserLogin');
    expect(f.names()).not.toContain('listRunFolder');
    expect(record.status).toBe('stopped');
    expect(record.stopReason).toBe('not checked: changedOutsideRunFolder');
    expect(record.runs[0].stop).toBe('setup failed: folder refused');
  });

  it('a copy that fails after the run folder exists still lists and deletes the run folder (review F2)', async () => {
    let n = 0;
    const twoRuns = { ...plan, runs: [{ n: 1, objectId: A, objectName: 'RPT_A', minutes: 10 }, { n: 2, objectId: A, objectName: 'RPT_A', minutes: 10 }] };
    const f = fakes({ copy: () => { if (n++ === 1) throw new Error('copy: HTTP 500'); return COPY; } });
    const { record } = await exploreRun({ plan: twoRuns, inputs, ctx, deps: f.deps });
    expect(f.calls.find(c => c[0] === 'listRunFolder')[2]).toBe('FOLDER');
    expect(f.calls.find(c => c[0] === 'deleteFolder')[2]).toEqual({ folderId: 'FOLDER', runsFolderId: 'RUNS' });
    expect(f.names()).not.toContain('browserLogin');
    expect(record.status).toBe('stopped');
    expect(record.stopReason).toBe('not checked: changedOutsideRunFolder');
    expect(record.safety.runFolderDeleted).toBe(true);
    expect(record.runs.map(r => r.stop)).toEqual(['setup failed: copy: HTTP 500', 'setup failed: copy: HTTP 500']);
    expect(f.calls.find(c => c[0] === 'writeStop')[1]).toBe('not checked: changedOutsideRunFolder');
  });
});

// Review F1: every postflight probe that throws reads as "not checked" (null), the other cleanup steps still run, and
// STOP and summary.json are always written.
describe('exploreRun postflight when a probe throws', () => {
  const boom = text => () => { throw new Error(text); };
  const secondSnapshotThrows = () => { let n = 0; return () => { if (n++ === 1) throw new Error('snapshot: HTTP 500'); return [{ id: A, dateModified: 't', version: 'v' }]; }; };
  const CLEANUP = ['listRunFolder', 'deleteFolder', 'restLogout', 'closeOurConnections', 'chromeLeft', 'passwordScan', 'writeStop', 'writeSummary'];
  const cases = [
    ['listRunFolder', boom('list folder FOLDER: HTTP 401'), 'not checked: changedOutsideRunFolder', 'listRunFolder: list folder FOLDER: HTTP 401'],
    ['snapshot', secondSnapshotThrows(), 'not checked: changedOutsideRunFolder', 'snapshot: snapshot: HTTP 500'],
    ['deleteFolder', boom('delete: HTTP 403'), 'not checked: runFolderDeleted', 'deleteFolder: delete: HTTP 403'],
    ['closeOurConnections', boom('no cluster nodes listed; cannot list connections'), 'not checked: sessionsLeft', 'closeOurConnections: no cluster nodes listed; cannot list connections'],
    ['chromeLeft', boom('pgrep failed'), 'not checked: chromeLeft', 'chromeLeft: pgrep failed'],
    ['passwordScan', boom('EACCES'), 'not checked: passwordHits', 'passwordScan: EACCES'],
  ];
  for (const [probe, fake, reason, error] of cases) {
    it(`${probe} throws: ${reason}, the rest of the cleanup runs, STOP and summary written`, async () => {
      const f = fakes({ [probe]: fake });
      const { record } = await exploreRun({ plan, inputs, ctx, deps: f.deps });
      expect(f.names()).toEqual(expect.arrayContaining(CLEANUP));
      expect(f.calls.find(c => c[0] === 'writeStop')[1]).toBe(reason);
      const summary = f.calls.find(c => c[0] === 'writeSummary')[1];
      expect(summary).toMatchObject({ status: 'stopped', stopReason: reason, postflightErrors: [error] });
      expect(validateRecord(summary)).toEqual([]);
      expect(record).toBe(summary);
    });
  }

  it('a failed REST logout is recorded, and the sweep, Chrome check and scan still run', async () => {
    const f = fakes({ openRest: () => ({ logout: async () => { throw new Error('logout: HTTP 401'); } }) });
    const { record } = await exploreRun({ plan, inputs, ctx, deps: f.deps });
    expect(f.names()).toEqual(expect.arrayContaining(['closeOurConnections', 'chromeLeft', 'passwordScan', 'writeSummary']));
    expect(record.postflightErrors).toEqual(['restLogout: logout: HTTP 401']);
    expect(record.status).toBe('ok');
  });

  it('writes summary.json even when writing STOP throws', async () => {
    const f = fakes({ chromeLeft: () => true, writeStop: boom('EROFS') });
    await expect(exploreRun({ plan, inputs, ctx, deps: f.deps })).rejects.toThrow('EROFS');
    expect(f.calls.find(c => c[0] === 'writeSummary')[1]).toMatchObject({ status: 'stopped', stopReason: 'Chrome left running' });
  });

  it('a clean run has no postflight errors', async () => {
    const { record } = await exploreRun({ plan, inputs, ctx, deps: fakes().deps });
    expect(record.postflightErrors).toEqual([]);
  });
});

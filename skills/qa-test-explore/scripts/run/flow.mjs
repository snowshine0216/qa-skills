// One qa-test-explore invocation (X5a): refuse on a STOP file or a failed account gate; copy the start reports into a
// new run folder; explore each copy; then always the postflight (run folder deleted, originals unchanged, objects the
// run opened all in the run folder, our sessions logged out and our connections closed, no Chrome, password scan);
// write summary.json; a failed safety check writes STOP. Every live step is a dependency (deps), so tests use fakes.
import { copyName, runFolderName } from '../lib/runFolder.mjs';
import { allowPrefix, bombadilArgs, prefixOf, startUrl } from '../lib/runSetup.mjs';
import { touchedOutside } from '../lib/touched.mjs';
import { safetyOf, statusOf } from '../lib/postflight.mjs';
import { runClasses, runRecord, touchedIds } from '../lib/assemble.mjs';
import { planReplays } from '../lib/liveCap.mjs';

const message = e => String(e?.message ?? e).slice(0, 200);
const unique = list => [...new Set(list)];

async function setUp({ plan, ctx, deps, rest }) {
  const runsId = await deps.ensureRuns(rest);
  const folderId = await deps.createRunFolder(rest, { parentId: runsId, runId: ctx.runId });
  const ids = unique(plan.runs.map(r => r.objectId));
  // One copy per run, even of the same report: a save in one run never reaches the next.
  const copies = {};
  for (const run of plan.runs) {
    copies[run.n] = await deps.copy(rest, { sourceId: run.objectId, name: copyName(prefixOf(ctx.runId), run.objectName ?? run.objectId, run.n), folderId });
  }
  const before = await deps.snapshot(rest, ids);
  return { runsId, folderId, copies, before, ids };
}

async function exploreOne({ run, plan, ctx, deps, setup, windows }) {
  const copyId = setup.copies[run.n];
  const base = { n: run.n, objectId: run.objectId, copyId, minutes: run.minutes, outDir: `${ctx.exploreDir}/run-${run.n}`, exit: null, stop: null, classes: 0 };
  const spec = await deps.makeSpec({ dir: `${base.outDir}/spec`, save: plan.save, copies: [copyId], folder: runFolderName(ctx.runId), prefix: prefixOf(ctx.runId) });
  const start = startUrl({ lib: ctx.lib, app: ctx.app, project: plan.projectId, objectId: copyId });
  const opened = deps.clock();
  const session = await deps.browserLogin({ start, port: ctx.port, n: run.n });
  windows.push({ start: opened, end: deps.clock() });
  try {
    if (!session.editor) return { run: { ...base, stop: `editor did not load: ${session.error ?? 'unknown'}` }, states: [] };
    const args = bombadilArgs({ port: ctx.port, minutes: run.minutes, allow: allowPrefix({ lib: ctx.lib, app: ctx.app, project: plan.projectId }), output: `${base.outDir}/run.bin`, start });
    const { exit } = await deps.bombadil({ args, cwd: spec, outDir: base.outDir, minutes: run.minutes });
    return { run: { ...base, exit }, explored: true };
  } catch (e) {
    return { run: { ...base, stop: message(e) }, states: [] };
  } finally {
    await session.logout?.();
    await session.close?.();
    windows.push({ start: deps.clock(), end: deps.clock() });
  }
}

async function readRun(deps, result, known) {
  if (!result.explored) return { run: result.run, states: [], classes: [] };
  const states = await deps.readStates(await deps.trace({ outDir: result.run.outDir }));
  const classes = runClasses(states, result.run.n, known);
  return { run: { ...result.run, classes: classes.length }, states, classes };
}

// X5b: gate the unknown classes under the live cap, before the run folder is deleted. Each replay copies the
// original afresh per session (replay-window --fresh-copy); its login windows join ours for the connection sweep.
const ESTIMATE_MINUTES = 60;
const sinceMinutes = (deps, startedMs) => (deps.clock() - startedMs) / 60000;
const tenths = ms => Math.round((ms / 60000) * 10) / 10;

async function replayOne({ deps, ctx, setup, runs, cls, k, windows }) {
  const outDir = `${ctx.exploreDir}/replay-${k}`;
  const t0 = deps.clock();
  const run = runs.find(r => r.n === cls.run);
  const result = await Promise.resolve().then(() => deps.replay({ cls, run, folderId: setup.folderId, out: outDir, k })).catch(() => ({ label: 'INCONCLUSIVE', windows: [] }));
  windows.push(...(result.windows ?? []));
  return { classId: cls.id, label: result.label, outDir, minutes: tenths(deps.clock() - t0) };
}

async function gateClasses({ plan, ctx, deps, setup, runs, classes, startedMs, windows }) {
  if (!deps.replay || !setup?.folderId) return { replays: [], deferred: [] };
  const cap = plan.replay.liveCapMinutes;
  const picked = planReplays({ classes, usedMinutes: sinceMinutes(deps, startedMs), capMinutes: cap, maxClasses: plan.replay.maxClasses, estimateMinutes: ESTIMATE_MINUTES });
  const replays = []; const late = [];
  for (const [i, classId] of picked.replay.entries()) {
    const used = Math.round(sinceMinutes(deps, startedMs));
    if (used + ESTIMATE_MINUTES > cap) { late.push({ classId, reason: `live cap: ${used}+${ESTIMATE_MINUTES} > ${cap} min` }); continue; }
    replays.push(await replayOne({ deps, ctx, setup, runs, cls: classes.find(c => c.id === classId), k: i + 1, windows }));
  }
  return { replays, deferred: [...picked.deferred, ...late] };
}

async function postflight({ deps, rest, setup, states, windows }) {
  const inFolder = setup?.folderId ? await deps.listRunFolder(rest, setup.folderId) : [];
  const runFolderIds = unique([...inFolder, ...Object.values(setup?.copies ?? {})]);
  const after = setup?.ids ? await deps.snapshot(rest, setup.ids) : null;
  const deleted = setup?.folderId ? await deps.deleteFolder(rest, { folderId: setup.folderId, runsFolderId: setup.runsId }) : { folderDeleted: null };
  await rest.logout();
  windows.push({ start: deps.clock(), end: deps.clock() });
  const conns = await deps.closeOurConnections(windows);
  return { touchedOutside: touchedOutside({ touched: touchedIds(states), runFolderIds }), originalsBefore: setup?.before ?? null,
    originalsAfter: after, folderDeleted: deleted.folderDeleted, ourConnectionsLeft: conns.left, chromeLeft: await deps.chromeLeft() };
}

export async function exploreRun({ plan, inputs, ctx, deps }) {
  if (await deps.stopExists()) return { refused: 'STOP file present: a failed safety check stopped this account; a human must clear it' };
  const gate = await deps.gate();
  if (!gate.ok) return { refused: `account gate failed: ${gate.text ?? ''}`.trim() };
  const startedMs = deps.clock();
  const windows = [{ start: startedMs, end: null }];
  const rest = await deps.openRest();
  windows[0].end = deps.clock();
  const runs = []; const states = []; const classes = []; let setup = null; let gated = { replays: [], deferred: [] };
  try {
    setup = await setUp({ plan, ctx, deps, rest });
    for (const run of plan.runs) {
      const read = await readRun(deps, await exploreOne({ run, plan, ctx, deps, setup, windows }), ctx.known);
      runs.push(read.run); states.push(...read.states); classes.push(...read.classes);
      if (read.run.exit !== null) await deps.pbtSummary?.(read.run);
    }
    gated = await gateClasses({ plan, ctx, deps, setup, runs, classes, startedMs, windows });
  } catch (e) {
    runs.push(...plan.runs.filter(r => !runs.some(x => x.n === r.n)).map(r => ({ n: r.n, objectId: r.objectId, copyId: null, minutes: r.minutes, outDir: null, exit: null, stop: `setup failed: ${message(e)}`, classes: 0 })));
  }
  const facts = await postflight({ deps, rest, setup, states, windows });
  const scan = await deps.passwordScan();
  const safety = safetyOf({ ...facts, gate: gate.gate, passwordHits: scan.hits, emptyPasswordAccounts: scan.emptyPasswordAccounts });
  const status = statusOf({ safety, runsValid: runs.length > 0 && runs.every(r => r.exit !== null && r.stop === null) });
  if (status.status === 'stopped') await deps.writeStop(status.stopReason);
  const record = runRecord({ ctx, plan, inputs, gate, runs, classes, ...gated, startedMs, endedMs: deps.clock(), safety, status });
  await deps.writeSummary(record);
  return { record };
}

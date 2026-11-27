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

// Keeps what it made before a failure (folder, copies so far), so the postflight still lists and deletes the folder.
async function setUp({ plan, ctx, deps, rest }) {
  let made = { runsId: null, folderId: null, copies: {}, before: null, ids: unique(plan.runs.map(r => r.objectId)), error: null };
  try {
    made = { ...made, runsId: await deps.ensureRuns(rest) };
    made = { ...made, folderId: await deps.createRunFolder(rest, { parentId: made.runsId, runId: ctx.runId }) };
    // One copy per run, even of the same report: a save in one run never reaches the next.
    for (const run of plan.runs) {
      const id = await deps.copy(rest, { sourceId: run.objectId, name: copyName(prefixOf(ctx.runId), run.objectName ?? run.objectId, run.n), folderId: made.folderId });
      made = { ...made, copies: { ...made.copies, [run.n]: id } };
    }
    return { ...made, before: await deps.snapshot(rest, made.ids) };
  } catch (e) {
    return { ...made, error: e };
  }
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

// A trace that cannot be read (bombadil trace failed, a bad line) marks only this run; its exit stays as it was.
async function readRun(deps, result, known) {
  if (!result.explored) return { run: result.run, states: [], classes: [] };
  try {
    const states = await deps.readStates(await deps.trace({ outDir: result.run.outDir }));
    const classes = runClasses(states, result.run.n, known);
    return { run: { ...result.run, classes: classes.length }, states, classes };
  } catch (e) {
    return { run: { ...result.run, stop: `trace failed: ${message(e)}` }, states: [], classes: [] };
  }
}

// X5b: gate the unknown classes under the live cap, before the run folder is deleted. Each replay copies the
// original afresh per session (replay-window --fresh-copy); its login windows join ours for the connection sweep.
// Minutes used round up, and each replay gets the minutes left under the cap as its time limit (review F3).
const ESTIMATE_MINUTES = 60;
const usedMinutes = (deps, startedMs) => Math.ceil((deps.clock() - startedMs) / 60000);
const tenths = ms => Math.round((ms / 60000) * 10) / 10;

async function replayOne({ deps, ctx, setup, runs, cls, k, windows, timeoutMinutes }) {
  const outDir = `${ctx.exploreDir}/replay-${k}`;
  const t0 = deps.clock();
  const run = runs.find(r => r.n === cls.run);
  const result = await Promise.resolve().then(() => deps.replay({ cls, run, folderId: setup.folderId, out: outDir, k, timeoutMinutes }))
    .catch(e => ({ label: 'INCONCLUSIVE', reason: `replay failed: ${message(e)}`, windows: [] }));
  windows.push(...(result.windows ?? []));
  return { classId: cls.id, label: result.label, reason: result.reason ?? null, outDir, minutes: tenths(deps.clock() - t0) };
}

async function gateClasses({ plan, ctx, deps, setup, runs, classes, startedMs, windows }) {
  if (!deps.replay || !setup?.folderId) return { replays: [], deferred: [] };
  const cap = plan.replay.liveCapMinutes;
  const picked = planReplays({ classes, usedMinutes: usedMinutes(deps, startedMs), capMinutes: cap, maxClasses: plan.replay.maxClasses, estimateMinutes: ESTIMATE_MINUTES });
  const replays = []; const late = [];
  for (const [i, classId] of picked.replay.entries()) {
    const used = usedMinutes(deps, startedMs);
    if (used + ESTIMATE_MINUTES > cap) { late.push({ classId, reason: `live cap: ${used}+${ESTIMATE_MINUTES} > ${cap} min` }); continue; }
    replays.push(await replayOne({ deps, ctx, setup, runs, cls: classes.find(c => c.id === classId), k: i + 1, windows, timeoutMinutes: cap - used }));
  }
  return { replays, deferred: [...picked.deferred, ...late] };
}

// One postflight step: its value, or the fallback (null reads as "not checked") and a non-secret error line. Every
// step runs whatever the others did.
async function attempt(name, step, fallback = null) {
  try {
    return { value: await step() };
  } catch (e) {
    return { value: fallback, error: `${name}: ${message(e)}` };
  }
}

async function cleanUp({ deps, rest, setup, windows }) {
  const folder = setup.folderId;
  const listed = await attempt('listRunFolder', () => (folder ? deps.listRunFolder(rest, folder) : []));
  const after = await attempt('snapshot', () => (setup.before ? deps.snapshot(rest, setup.ids) : null));
  const deleted = await attempt('deleteFolder', async () => (folder ? (await deps.deleteFolder(rest, { folderId: folder, runsFolderId: setup.runsId })).folderDeleted : null));
  const logout = await attempt('restLogout', () => rest.logout());
  windows.push({ start: deps.clock(), end: deps.clock() });
  const conns = await attempt('closeOurConnections', async () => (await deps.closeOurConnections(windows)).left);
  const chrome = await attempt('chromeLeft', () => deps.chromeLeft());
  const scan = await attempt('passwordScan', () => deps.passwordScan());
  return { listed, after, deleted, logout, conns, chrome, scan };
}

async function postflight({ deps, rest, setup, states, windows, gate }) {
  const steps = await cleanUp({ deps, rest, setup, windows });
  const runFolderIds = steps.listed.value ? unique([...steps.listed.value, ...Object.values(setup.copies)]) : null;
  const safety = safetyOf({ touchedOutside: runFolderIds ? touchedOutside({ touched: touchedIds(states), runFolderIds }) : null,
    originalsBefore: setup.before, originalsAfter: steps.after.value, folderDeleted: steps.deleted.value, ourConnectionsLeft: steps.conns.value,
    chromeLeft: steps.chrome.value, gate: gate.gate, passwordHits: steps.scan.value?.hits ?? null, emptyPasswordAccounts: steps.scan.value?.emptyPasswordAccounts ?? 0 });
  return { safety, errors: Object.values(steps).map(s => s.error).filter(Boolean) };
}

const setupFailed = (plan, runs, e) => plan.runs.filter(r => !runs.some(x => x.n === r.n))
  .map(r => ({ n: r.n, objectId: r.objectId, copyId: null, minutes: r.minutes, outDir: null, exit: null, stop: `setup failed: ${message(e)}`, classes: 0 }));

async function exploreAll({ plan, ctx, deps, setup, startedMs, windows }) {
  const runs = []; const states = []; const classes = [];
  if (setup.error) return { runs: setupFailed(plan, runs, setup.error), states, classes, gated: { replays: [], deferred: [] } };
  try {
    for (const run of plan.runs) {
      const read = await readRun(deps, await exploreOne({ run, plan, ctx, deps, setup, windows }), ctx.known);
      runs.push(read.run); states.push(...read.states); classes.push(...read.classes);
      if (read.run.exit !== null) await deps.pbtSummary?.(read.run);
    }
    return { runs, states, classes, gated: await gateClasses({ plan, ctx, deps, setup, runs, classes, startedMs, windows }) };
  } catch (e) {
    return { runs: [...runs, ...setupFailed(plan, runs, e)], states, classes, gated: { replays: [], deferred: [] } };
  }
}

export async function exploreRun({ plan, inputs, ctx, deps }) {
  if (await deps.stopExists()) return { refused: 'STOP file present: a failed safety check stopped this account; a human must clear it' };
  const gate = await deps.gate();
  if (!gate.ok) return { refused: `account gate failed: ${gate.text ?? ''}`.trim() };
  const startedMs = deps.clock();
  const windows = [{ start: startedMs, end: null }];
  const rest = await deps.openRest();
  windows[0].end = deps.clock();
  const setup = await setUp({ plan, ctx, deps, rest });
  const { runs, states, classes, gated } = await exploreAll({ plan, ctx, deps, setup, startedMs, windows });
  const { safety, errors } = await postflight({ deps, rest, setup, states, windows, gate });
  const status = statusOf({ safety, runsValid: runs.length > 0 && runs.every(r => r.exit !== null && r.stop === null) });
  const record = runRecord({ ctx, plan, inputs, gate, runs, classes, ...gated, startedMs, endedMs: deps.clock(), safety, status, postflightErrors: errors });
  try {
    if (status.status === 'stopped') await deps.writeStop(status.stopReason);
  } finally {
    await deps.writeSummary(record);
  }
  return { record };
}

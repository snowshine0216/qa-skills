// T3.5 automated replay of an action window (the 2-of-3 replay gate). Plans the window from a `bombadil trace
// --json` file and one violated property (skills/qa-test-plan/scripts/lib/formal/replayWindow.mjs), then replays it
// in fresh Playwright sessions (Chrome, 1024x768, the lane account, ~3 s per step) and checks the oracle.
// Usage: node replay-window.mjs <trace.json> <property> --start <url|/path> --out <dir> [--at i] [--onset i] [--window n]
//          [--runs 3] [--pace-ms 3000] [--allow-url <prefix>] [--profile-root <dir>] [--then-ok] [--allow-home] [--dry-run]
// --then-ok: after a reproduced error dialog, press its OK and hold 15 s: are the editor panels gone (BCIN-10869)?
//   replay.json gets afterOk per session and afterOkVerdict (the same 2-of-N rule).
// --profile-root (default <tmpdir>/formal-replay-profiles): one fresh Chrome profile per session; after a batch
//   `pkill -f -- "--user-data-dir=<profile-root>"` stops a left-over Chrome without touching other browsers.
// --allow-home (round 2, INV_ASK): the exact Library home (<lib>/app, where Don't Save lands after a direct /edit
//   start) is inside the boundary too. A seam step (t33Seam in the window) re-arms the same seam (replay-seam.mjs);
//   the live replay then needs a Node that strips types (22.18+ / 23.6+).
// Env (not with --dry-run): ENV_FILE (the only source of credentials), USER_VAR / PASS_VAR (the NAMES of the
// account variables), LIB_VAR (default QA_ENV_TEC_L_1183620_LIBRARY_URL). Nothing secret goes on argv or into out.
// Writes <out>/plan.json, and without --dry-run <out>/replay.json (sessions, verdict) and session-<n>.png.
// --reduce [--reduce-budget 30] (round 3): reduce the run window automatically (replay-reduce.mjs: pre-pass, ddmin,
//   then the gate and a control on the result); the window defaults to 16 and the trace must be a recorded run.
//   Writes <out>/reduce.json and <out>/reduce-sessions.jsonl instead of replay.json.
// --from-load (round 4): the window starts at the first state after the last page load (Reload, Back, a navigation)
//   before the anchor instead of the last --window actions, so the replay rebuilds the run's page state.
// qa-test-explore (X5b, ADR 0061): --fresh-copy <sourceId> --copy-folder <folderId> --copy-prefix <p> --project <id>
//   copies the source into the folder before every session and starts there (a save never leaks between sessions);
//   --no-sweep keeps the runner from sweeping the account's connections (a shared account; the caller closes its own).
//   With ALLOW_EMPTY_PASS=1 an empty password is valid. The copier's REST login window goes to reduce-sessions.jsonl
//   (replay-copier.mjs), so the caller's sweep closes that connection too.
// Window ends are rules (lib/formal/replayAnchors.mjs); a property whose rule finds nothing exits 2 ("no anchor").
// After a batch: run infra/close-lane-sessions.mjs (the per-session logout is not enough on its own). With --reduce
// the runner also sweeps the lane between sessions (replay-sweep.mjs: after an invalid session, every 10 sessions).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { notRecorded } from '../../../../skills/qa-test-plan/scripts/lib/formal/reduceRecord.mjs';
import { bindUnits, prePass } from '../../../../skills/qa-test-plan/scripts/lib/formal/reduceUnits.mjs';
import { parseTraceText, replayPlan } from '../../../../skills/qa-test-plan/scripts/lib/formal/replayWindow.mjs';
import { needAnotherSession, replayVerdict } from '../../../../skills/qa-test-plan/scripts/lib/formal/replayVerdict.mjs';
import { freshStartUrl } from '../../../../skills/qa-test-explore/scripts/lib/replayArgs.mjs';

const USAGE = 'usage: node replay-window.mjs <trace.json> <property> --start <url|/path> --out <dir> [--at i] [--onset i] [--window n] [--runs 3] [--pace-ms 3000] [--allow-url <prefix>] [--profile-root <dir>] [--then-ok] [--allow-home] [--reduce] [--reduce-budget 30] [--from-load] [--dry-run]';
const FLAGS = { '--at': 'at', '--onset': 'onset', '--window': 'window', '--runs': 'runs', '--pace-ms': 'paceMs', '--start': 'start', '--out': 'out', '--allow-url': 'allowUrl', '--profile-root': 'profileRoot', '--reduce-budget': 'reduceBudget',
  '--fresh-copy': 'freshCopy', '--copy-folder': 'copyFolder', '--copy-prefix': 'copyPrefix', '--project': 'project' };
const NUMERIC = new Set(['at', 'onset', 'window', 'runs', 'paceMs', 'reduceBudget']);

function parseArgs(argv) {
  const opts = { runs: 3, paceMs: 3000, reduceBudget: 30, dryRun: false, positional: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--then-ok') opts.thenOk = true;
    else if (a === '--allow-home') opts.allowHome = true;
    else if (a === '--reduce') opts.reduce = true;
    else if (a === '--from-load') opts.fromLoad = true;
    else if (a === '--no-sweep') opts.noSweep = true;
    else if (FLAGS[a]) { const key = FLAGS[a]; const v = argv[++i]; opts[key] = NUMERIC.has(key) ? Number(v) : v; }
    else opts.positional.push(a);
  }
  return { ...opts, window: opts.window ?? (opts.reduce ? 16 : 8) };
}

// The boundary: the start URL without its editor tail (run.sh's --allow-url is "<.../objectId>*").
const defaultAllowUrl = start => start.replace(/(\/K53--K46)?\/edit([?#].*)?$/, '');

function fail(message) {
  process.stderr.write(`[replay] ${message}\n`);
  process.exit(2);
}

// One fresh session per call: run(plan, shotName).
async function sessionRunner(opts) {
  const { libraryUrl, runSession } = await import('./replay-session.mjs');
  const lib = libraryUrl();
  const start = opts.start.startsWith('/') ? lib + opts.start : opts.start;
  const allowUrl = opts.allowUrl ?? defaultAllowUrl(start);
  const profileRoot = opts.profileRoot ?? join(tmpdir(), 'formal-replay-profiles');
  const copier = opts.freshCopy ? await freshCopier(opts, lib) : null;
  const startOf = async () => (copier ? freshStartUrl(start, await copier.next()) : start);
  const run = async (plan, shot) => runSession({ plan, start: await startOf(), allowUrl, lib, paceMs: opts.paceMs, shot: join(opts.out, shot), profileRoot, thenOk: opts.thenOk && !opts.reduce, allowHome: opts.allowHome ? `${lib}/app` : null });
  const { sweepLane } = await import('./replay-sweep.mjs');
  return { start, allowUrl, run, sweep: opts.reduce && !opts.noSweep ? sweepLane : undefined, close: () => copier?.close() };
}

// One REST session of the replay account for the whole batch (replay-copier.mjs); with --reduce its login window goes
// to <out>/reduce-sessions.jsonl with the sessions', so the caller's connection sweep closes it too.
async function freshCopier(opts, lib) {
  if (!opts.copyFolder || !opts.copyPrefix || !opts.project) fail('--fresh-copy needs --copy-folder, --copy-prefix and --project');
  const { credentialsFor, readEnvFile, restLogin } = await import('../../../../skills/qa-test-explore/scripts/rest/session.mjs');
  const { copyReport } = await import('../../../../skills/qa-test-explore/scripts/rest/objects.mjs');
  const copier = await import('./replay-copier.mjs');
  const env = readEnvFile(process.env.ENV_FILE);
  const creds = credentialsFor(env, { user: process.env.USER_VAR, pass: process.env.PASS_VAR }, { allowEmptyPassword: process.env.ALLOW_EMPTY_PASS === '1' });
  return copier.freshCopier({
    prefix: opts.copyPrefix,
    login: () => restLogin({ fetch, lib: `${lib}/`, ...creds }),
    copy: ({ session, name }) => copyReport({ session, projectId: opts.project, sourceId: opts.freshCopy, name, folderId: opts.copyFolder }),
    record: opts.reduce ? line => copier.appendSessionLine(opts.out, line) : undefined,
  });
}

async function liveSessions(plan, opts) {
  const { start, allowUrl, run, close } = await sessionRunner(opts);
  const sessions = [];
  while (needAnotherSession(sessions, opts.runs)) {
    const n = sessions.length + 1;
    const s = await run(plan, `session-${n}.png`);
    sessions.push({ n, ...s });
    process.stdout.write(`[replay] session ${n}: ${s.valid ? (s.reproduced ? 'reproduced' : 'not reproduced') : `invalid (${s.invalidReason})`}: ${s.note}\n`);
  }
  await close?.();
  return { start, allowUrl, sessions };
}

// --reduce: only from a recorded run; the pre-pass and the units ddmin will start from (the dry run stops here).
function reducePreview(plan, states, opts) {
  const missing = notRecorded(states, plan.carriedSeam ?? plan.from, plan.to);
  if (missing.length) fail(`--reduce: not a recorded run (no browser resources in state ${missing.slice(0, 5).join(', ')}): reductions start from a recorded Bombadil run window, never a hand-built one`);
  const pre = prePass(plan.steps);
  return { budget: opts.reduceBudget, prePass: pre, units: bindUnits(plan.steps, pre.kept) };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const [tracePath, property] = opts.positional;
  if (!tracePath || !property || !opts.start || !opts.out) fail(USAGE);
  let plan;
  let states;
  try {
    states = parseTraceText(readFileSync(tracePath, 'utf8'));
    plan = replayPlan(states, property, { window: opts.window, onset: opts.onset, at: opts.at, fromLoad: opts.fromLoad === true });
  } catch (e) { fail(e.message); }
  const reduce = opts.reduce ? reducePreview(plan, states, opts) : undefined;
  mkdirSync(opts.out, { recursive: true });
  const allowUrl = opts.allowUrl ?? defaultAllowUrl(opts.start);
  writeFileSync(join(opts.out, 'plan.json'), `${JSON.stringify({ trace: tracePath, ...plan, allowUrl, reduce }, null, 2)}\n`);
  process.stdout.write(`[replay] ${property}: onset ${plan.onset}, anchor ${plan.anchor}, ${plan.windowMode} window ${plan.from}-${plan.to}${plan.load === null ? '' : ` (load at ${plan.load})`}, ${plan.steps.length} steps; oracle: ${plan.oracle.text}\n`);
  if (reduce) process.stdout.write(`[replay] pre-pass drops ${reduce.prePass.dropped.length} of ${plan.steps.length} steps; ${reduce.units.length} units; budget ${reduce.budget} sessions\n`);
  if (opts.dryRun) return;
  if (opts.reduce) {
    const { reduceLive } = await import('./replay-reduce.mjs');
    const runner = await sessionRunner(opts);
    try {
      await reduceLive({ trace: tracePath, plan, opts, runner });
    } finally {
      await runner.close?.();
    }
    return;
  }
  const startedAt = new Date();
  const live = await liveSessions(plan, opts);
  const verdict = replayVerdict(live.sessions, opts.runs);
  // --then-ok: the same 2-of-N rule for 'panels gone after the OK', over the sessions where OK was pressed.
  const afterOkVerdict = opts.thenOk ? replayVerdict(live.sessions.map(s => ({ valid: s.valid && s.afterOk?.pressed === true, reproduced: s.afterOk?.panelsGone === true })), opts.runs) : undefined;
  const record = {
    schema: 'formal-replay/v1', trace: tracePath, property, runs: opts.runs, paceMs: opts.paceMs, ...live, plan, verdict, afterOkVerdict,
    startedAt: startedAt.toISOString(), wallSeconds: Math.round((Date.now() - startedAt.getTime()) / 1000),
  };
  writeFileSync(join(opts.out, 'replay.json'), `${JSON.stringify(record, null, 2)}\n`);
  process.stdout.write(`[replay] verdict ${verdict} (${live.sessions.filter(s => s.valid && s.reproduced).length} of ${live.sessions.filter(s => s.valid).length} valid sessions reproduced)\n`);
}

await main();

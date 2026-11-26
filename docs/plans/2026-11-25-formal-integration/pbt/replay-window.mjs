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
// After a batch: run infra/close-lane-sessions.mjs (the per-session logout is not enough on its own).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseTraceText, replayPlan } from '../../../../skills/qa-test-plan/scripts/lib/formal/replayWindow.mjs';
import { needAnotherSession, replayVerdict } from '../../../../skills/qa-test-plan/scripts/lib/formal/replayVerdict.mjs';

const USAGE = 'usage: node replay-window.mjs <trace.json> <property> --start <url|/path> --out <dir> [--at i] [--onset i] [--window n] [--runs 3] [--pace-ms 3000] [--allow-url <prefix>] [--profile-root <dir>] [--then-ok] [--allow-home] [--dry-run]';
const FLAGS = { '--at': 'at', '--onset': 'onset', '--window': 'window', '--runs': 'runs', '--pace-ms': 'paceMs', '--start': 'start', '--out': 'out', '--allow-url': 'allowUrl', '--profile-root': 'profileRoot' };
const NUMERIC = new Set(['at', 'onset', 'window', 'runs', 'paceMs']);

function parseArgs(argv) {
  const opts = { window: 8, runs: 3, paceMs: 3000, dryRun: false, positional: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--then-ok') opts.thenOk = true;
    else if (a === '--allow-home') opts.allowHome = true;
    else if (FLAGS[a]) { const key = FLAGS[a]; const v = argv[++i]; opts[key] = NUMERIC.has(key) ? Number(v) : v; }
    else opts.positional.push(a);
  }
  return opts;
}

// The boundary: the start URL without its editor tail (run.sh's --allow-url is "<.../objectId>*").
const defaultAllowUrl = start => start.replace(/(\/K53--K46)?\/edit([?#].*)?$/, '');

function fail(message) {
  process.stderr.write(`[replay] ${message}\n`);
  process.exit(2);
}

async function liveSessions(plan, opts) {
  const { libraryUrl, runSession } = await import('./replay-session.mjs');
  const lib = libraryUrl();
  const start = opts.start.startsWith('/') ? lib + opts.start : opts.start;
  const allowUrl = opts.allowUrl ?? defaultAllowUrl(start);
  const sessions = [];
  while (needAnotherSession(sessions, opts.runs)) {
    const n = sessions.length + 1;
    const s = await runSession({ plan, start, allowUrl, lib, paceMs: opts.paceMs, shot: join(opts.out, `session-${n}.png`), profileRoot: opts.profileRoot ?? join(tmpdir(), 'formal-replay-profiles'), thenOk: opts.thenOk, allowHome: opts.allowHome ? `${lib}/app` : null });
    sessions.push({ n, ...s });
    process.stdout.write(`[replay] session ${n}: ${s.valid ? (s.reproduced ? 'reproduced' : 'not reproduced') : `invalid (${s.invalidReason})`}: ${s.note}\n`);
  }
  return { start, allowUrl, sessions };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const [tracePath, property] = opts.positional;
  if (!tracePath || !property || !opts.start || !opts.out) fail(USAGE);
  let plan;
  try {
    plan = replayPlan(parseTraceText(readFileSync(tracePath, 'utf8')), property, { window: opts.window, onset: opts.onset, at: opts.at });
  } catch (e) { fail(e.message); }
  mkdirSync(opts.out, { recursive: true });
  const allowUrl = opts.allowUrl ?? defaultAllowUrl(opts.start);
  writeFileSync(join(opts.out, 'plan.json'), `${JSON.stringify({ trace: tracePath, ...plan, allowUrl }, null, 2)}\n`);
  process.stdout.write(`[replay] ${property}: onset ${plan.onset}, window ${plan.from}-${plan.to}, ${plan.steps.length} steps; oracle: ${plan.oracle.text}\n`);
  if (opts.dryRun) return;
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

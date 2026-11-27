// The live dependencies of flow.mjs: the account gate, the exploration account's REST session and browser login, the
// admin connection sweep (our own login windows only), and the local steps (local.mjs). Credentials stay here:
// nothing returned or logged holds one.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { ourConnections } from '../lib/connections.mjs';
import { gateResult } from '../lib/runHelpers.mjs';
import { childNodeFlags, lastLine, replayCommand, replayOutcome, sessionWindows } from '../lib/replayArgs.mjs';
import { ADMIN_VARS as ADMIN, absOutputPath, allowPrefix, prefixOf, startUrl } from '../lib/runSetup.mjs';
import { credentialsFor, restLogin } from '../rest/session.mjs';
import { copyReport, createRunFolder, deleteRunFolder, ensureRunsFolder, listFolder, myReportsId, originalsSnapshot } from '../rest/objects.mjs';
import { closeConnections, listUserConnections } from '../rest/monitors.mjs';
import { loginBrowser } from '../rest/browserLogin.mjs';
import * as local from './local.mjs';

const run = promisify(execFile);
// The code lives in this checkout; outputs live in the primary checkout (mainRoot).
const REPO_DIR = join(local.SKILL_DIR, '../..');
const REPLAY = join(REPO_DIR, 'docs/plans/2026-11-25-formal-integration/pbt/replay-window.mjs');

async function gate({ mainRoot, lib, prefix, bypassReason }) {
  const args = [join(REPO_DIR, 'bin/strategy-test-account-gate'), '--account', prefix, '--url', lib,
    ...(bypassReason ? ['--allow-bypass', prefix, '--reason', bypassReason] : [])];
  const r = await run(process.execPath, args, { cwd: mainRoot, timeout: 120000 }).then(o => ({ code: 0, out: o.stdout }), e => ({ code: e.code ?? 1, out: String(e.stdout ?? '') }));
  return gateResult(r.code, r.out);
}

// fetch: tests. The admin is logged out whatever the listing or the closes did.
export async function sweep({ env, lib, user, windows, fetch = globalThis.fetch }) {
  const admin = await restLogin({ fetch, lib, ...credentialsFor(env, ADMIN) });
  try {
    const mine = () => listUserConnections({ session: admin, userName: user }).then(c => ourConnections({ connections: c, user, windows }));
    await closeConnections({ session: admin, ids: (await mine()).close });
    return { left: (await mine()).close.length };
  } finally {
    await admin.logout();
  }
}

const readJson = path => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; } };
const readLines = path => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : []);
// The replay child's own output, kept next to its plan.json (it prints no credential; the postflight scan checks).
const writeReplayLog = (outAbs, { exitCode, stdout, stderr }) => {
  mkdirSync(outAbs, { recursive: true });
  writeFileSync(join(outAbs, 'replay.log'), `${String(stdout ?? '')}${String(stderr ?? '')}[exit ${exitCode}]\n`);
};

// One class through replay-window --reduce, on fresh copies of the run's original, with the exploration account. The
// child gets the minutes left under the live cap; one stopped there is INCONCLUSIVE (replayOutcome). It runs with the
// parent's --use-system-ca, and its stdout and stderr go to <out>/replay.log. exec, execArgv: tests.
export async function replayClass({ cls, run: r, folderId, out, k, timeoutMinutes = 120 }, { abs, lib, ctx, plan, vars, envFile, profileRoot, exec = run, execArgv = process.execArgv }) {
  const outAbs = abs(out);
  const args = replayCommand({ script: REPLAY, trace: abs(`${r.outDir}/trace.json`), property: cls.property, at: cls.first, out: outAbs,
    start: startUrl({ lib, app: ctx.app, project: plan.projectId, objectId: r.copyId }), allow: allowPrefix({ lib, app: ctx.app, project: plan.projectId }),
    sourceId: r.objectId, folderId, prefix: `${prefixOf(ctx.runId)}_r${k}`, profileRoot: join(profileRoot, `replay-${k}`), projectId: plan.projectId });
  const childEnv = { ...process.env, ENV_FILE: envFile, USER_VAR: vars.user, PASS_VAR: vars.pass, LIB_VAR: vars.libraryUrl, ALLOW_EMPTY_PASS: '1' };
  const child = await exec(process.execPath, [...childNodeFlags(execArgv), ...args], { cwd: REPO_DIR, env: childEnv, timeout: timeoutMinutes * 60000, maxBuffer: 64 * 1024 * 1024 })
    .then(o => ({ exitCode: 0, timedOut: false, stdout: o?.stdout, stderr: o?.stderr }),
      e => ({ exitCode: e?.code ?? 1, timedOut: e?.killed === true, stdout: e?.stdout, stderr: e?.stderr }));
  writeReplayLog(outAbs, child);
  const outcome = replayOutcome({ reduce: readJson(join(outAbs, 'reduce.json')), timedOut: child.timedOut, timeoutMinutes,
    exitCode: child.exitCode, lastLine: lastLine(child.stderr) || lastLine(child.stdout) });
  return { ...outcome, windows: sessionWindows(readLines(join(outAbs, 'reduce-sessions.jsonl'))) };
}

export async function liveDeps({ env, envFile, vars, lib, mainRoot, ctx, plan, bypassReason, stopFile }) {
  const creds = credentialsFor(env, vars, { allowEmptyPassword: true });
  const projectId = plan.projectId;
  const abs = rel => join(mainRoot, rel);
  const profileRoot = abs(`${ctx.exploreDir}/profiles`);
  const { chromium } = await import('playwright');
  return {
    clock: () => Date.now(),
    stopExists: async () => existsSync(stopFile),
    gate: () => gate({ mainRoot, lib, prefix: vars.gatePrefix, bypassReason }),
    openRest: async () => { const s = await restLogin({ fetch, lib, ...creds }); return { session: s, logout: () => s.logout() }; },
    ensureRuns: async r => (await ensureRunsFolder({ session: r.session, projectId, myReportsId: await myReportsId({ session: r.session, projectId }) })).id,
    createRunFolder: async (r, o) => (await createRunFolder({ session: r.session, projectId, ...o })).id,
    copy: async (r, o) => (await copyReport({ session: r.session, projectId, ...o })).id,
    snapshot: (r, ids) => originalsSnapshot({ session: r.session, projectId, ids }),
    listRunFolder: async (r, folderId) => (await listFolder({ session: r.session, projectId, folderId })).map(i => i.id),
    deleteFolder: (r, o) => deleteRunFolder({ session: r.session, projectId, ...o }),
    // Loop B: the profile's current tuning (profiles/report-editor/tuning.json) goes into every run copy.
    makeSpec: o => local.makeSpec({ ...o, dir: abs(o.dir), tuning: readJson(join(local.SKILL_DIR, 'profiles/report-editor/tuning.json'))?.weights ?? {} }),
    browserLogin: ({ start, port, n }) => loginBrowser({ chromium, userDataDir: join(profileRoot, `run-${n}`), port, start, ...creds }),
    bombadil: ({ args, cwd, outDir, minutes }) => local.bombadil({ args: absOutputPath(args, abs), cwd, outDir: abs(outDir), minutes }),
    trace: ({ outDir }) => local.trace({ outDir: abs(outDir) }),
    readStates: local.readStates,
    replay: o => replayClass(o, { abs, lib, ctx, plan, vars, envFile, profileRoot }),
    pbtSummary: r => run(process.execPath, [join(REPO_DIR, 'skills/qa-test-plan/scripts/pbt-summary.mjs'), abs(r.outDir), '--surface', 'report-editor',
      '--target', `${ctx.runId}-run${r.n}`, ...(ctx.key ? ['--feature-key', ctx.key] : [])], { cwd: mainRoot, timeout: 60000 }).catch(() => null),
    closeOurConnections: windows => sweep({ env, lib, user: creds.username, windows }),
    chromeLeft: () => local.chromeLeft(profileRoot),
    passwordScan: async () => ({ hits: local.passwordHits(abs(ctx.exploreDir), [creds.password, env[ADMIN.pass]]), emptyPasswordAccounts: creds.password === '' ? 1 : 0 }),
    writeStop: async reason => local.writeFile(stopFile, `${new Date().toISOString()} ${ctx.runId}: ${reason}\nRemove this file only after checking the run (${ctx.exploreDir}).\n`),
    writeSummary: async record => local.writeFile(abs(`${ctx.exploreDir}/summary.json`), `${JSON.stringify(record, null, 2)}\n`),
  };
}

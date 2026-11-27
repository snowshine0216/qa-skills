// explore.mjs run (I/O edge): resolve the environment, the account variables (names only) and the run folder, then
// either print what would run (--dry-run: no login, no server) or run flow.mjs with the live dependencies. --run-id
// reuses the id a dry run printed, so the explore folder is known (and can be session-stamped) before the live run.
// Exit: 0 ok (or a dry run), 1 the run finished but was invalid or stopped, 2 usage or setup problems, 3 refused
// (STOP file, account gate).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveMainRepoRoot } from '../../../../lib/run-trace/paths.mjs';
import { readEnvFile } from '../rest/session.mjs';
import { envConfigFor } from '../lib/runHelpers.mjs';
import { allowPrefix, isRunId, prefixOf, runIdOf, stopFilePath } from '../lib/runSetup.mjs';
import { SKILL_DIR, profileVersion } from './local.mjs';

const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const knownFor = envId => [join(SKILL_DIR, 'profiles/report-editor/known/any.json'), join(SKILL_DIR, `profiles/report-editor/known/${envId}.json`)]
  .filter(existsSync).flatMap(readJson);
const say = (stream, obj) => stream.write(`${typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2)}\n`);

function setup({ plan, inputs, now, port, runId: givenRunId }) {
  const mainRoot = resolveMainRepoRoot({ env: process.env });
  const cfg = envConfigFor(readJson(join(SKILL_DIR, 'config/environments.json')), plan.envId);
  const projectId = plan.projectId ?? readJson(join(SKILL_DIR, 'config/environments.json'))[plan.envId]?.project ?? null;
  const envFile = process.env.ENV_FILE || join(mainRoot, '.env');
  const env = existsSync(envFile) ? readEnvFile(envFile) : {};
  const missing = [plan.vars.user, plan.vars.pass, plan.vars.libraryUrl].filter(name => !(name in env));
  const badRunId = givenRunId !== undefined && !isRunId(givenRunId) ? ['--run-id must be YYYYMMDD-HHMMSS, as a dry run prints it'] : [];
  const problems = [...cfg.problems, ...(projectId ? [] : ['no project: pass --project']), ...missing.map(n => `ENV_FILE has no ${n}`), ...badRunId];
  const runId = givenRunId ?? runIdOf(now);
  const lib = String(env[plan.vars.libraryUrl] ?? '');
  const ctx = { runId, lib, app: cfg.app, key: inputs.key ?? null, port, known: knownFor(plan.envId), exploreDir: `output/qa-test-explore/${inputs.key ?? plan.envId}/${runId}` };
  return { problems, mainRoot, env, envFile, lib, ctx, bypassReason: cfg.bypassReason, plan: { ...plan, projectId }, stopFile: stopFilePath(mainRoot, plan.envId) };
}

function dryRun(s) {
  const view = { dryRun: true, runId: s.ctx.runId, exploreDir: s.ctx.exploreDir, save: s.plan.save, runs: s.plan.runs, replay: s.plan.replay,
    projectId: s.plan.projectId, app: s.ctx.app, allow: `${allowPrefix({ lib: s.lib, app: s.ctx.app, project: s.plan.projectId })}*`,
    runFolder: `My Reports/QA_EXPLORE_RUNS/${s.ctx.runId}`, saveAsPrefix: prefixOf(s.ctx.runId), accountGate: s.plan.vars.gatePrefix,
    bypassAllowed: s.bypassReason !== null, emptyPassword: s.env[s.plan.vars.pass] === '', stopFile: s.stopFile, knownSignatures: s.ctx.known.length };
  say(process.stdout, view);
  if (!existsSync(s.stopFile)) return 0;
  say(process.stderr, `refused: STOP file present (${s.stopFile}); a human must check the last run and remove it`);
  return 3;
}

async function live(s, inputs) {
  const { liveDeps } = await import('./deps.mjs');
  const { exploreRun } = await import('./flow.mjs');
  const ctx = { ...s.ctx, profileVersion: await profileVersion() };
  const deps = await liveDeps({ env: s.env, envFile: s.envFile, vars: s.plan.vars, lib: s.lib, mainRoot: s.mainRoot, ctx, plan: s.plan, bypassReason: s.bypassReason, stopFile: s.stopFile });
  const result = await exploreRun({ plan: s.plan, inputs, ctx, deps });
  if (result.refused) { say(process.stderr, `refused: ${result.refused}`); return 3; }
  say(process.stdout, { summary: `${ctx.exploreDir}/summary.json`, status: result.record.status, stopReason: result.record.stopReason });
  return result.record.status === 'ok' ? 0 : 1;
}

export async function runCommand({ plan, inputs, dryRun: dry, port = 9361, now = new Date(), runId }) {
  const s = setup({ plan, inputs, now, port, runId });
  if (s.problems.length) { say(process.stderr, s.problems.join('\n')); return 2; }
  return dry ? dryRun(s) : live(s, inputs);
}

// The context of one unattended fix (SPEC-actions "Clarified in F5", ADR 0055), I/O edge: every path, branch,
// repo, base, CI label and job derived in code from the caseId, never from an agent or a command argument:
//   data root   QA_SKILLS_MAIN_ROOT or the primary checkout (resolveMainRepoRoot), canonical
//   run         <dataRoot>/output/automation-review/<profile>/<folder>, whose run.json names that runId
//   layout      fixLayout.mjs (fix run folder, worktree, branch, push record)
//   profile     skills/automation-review/profiles/<profile>.json (the test seam folder only under
//               AUTOMATION_REVIEW_TEST_SEAMS=1): testRepo.path (realpath) and branch, ci
//   case        cases/<slug>.json: job and build number; the redacted console evidence/_consoles/<job>_<n>.redacted.txt
// AUTOMATION_REVIEW_SESSION_CASE (set by scheduled.sh for a session) refuses every other case.
import { readFile, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveMainRepoRoot } from '../run-trace/paths.mjs';
import { runFolderOf } from './dataRoot.mjs';
import { fixBranchOf, fixDirOf, fixPushRecordOf, fixWorktreeOf } from './fixLayout.mjs';
import { runIdOfCaseId } from './handoff.mjs';
import { slug } from './ids.mjs';
import { profilesDirOf } from './testSeams.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const COMMITTED_PROFILES_DIR = resolve(HERE, '..', '..', 'skills', 'automation-review', 'profiles');

const fail = (error) => ({ ok: false, error });
const readJson = (path) => readFile(path, 'utf8').then(JSON.parse, () => null);
const canonical = (path) => realpath(path).catch(() => resolve(path));
const expandHome = (path, env) => (path.startsWith('~/') ? join(env.HOME || homedir(), path.slice(2)) : path);
const consoleOf = (runDir, job, build) => join(runDir, 'evidence', '_consoles', `${String(job).replace(/[^A-Za-z0-9_-]/g, '_')}_${build}.redacted.txt`);

const sessionError = (caseId, env) => {
  const session = env.AUTOMATION_REVIEW_SESSION_CASE;
  return session && session !== caseId ? `${caseId} is not this session case (${session})` : null;
};

const profileOf = async (profileId, env) => {
  const profile = await readJson(join(profilesDirOf(env, COMMITTED_PROFILES_DIR), `${profileId}.json`));
  if (!profile?.testRepo?.path || !profile.testRepo.branch || !profile.ci) return null;
  return { repo: await canonical(expandHome(profile.testRepo.path, env)), baseBranch: profile.testRepo.branch, ci: profile.ci };
};

const runOf = async (dataRoot, runId) => {
  const runDir = runFolderOf(dataRoot, runId);
  const run = runDir ? await readJson(join(runDir, 'run.json')) : null;
  return run?.apiVersion === 'automation-review/v1' && run.runId === runId ? runDir : null;
};

/** @returns {Promise<{ ok: true, context } | { ok: false, error }>} */
export const readFixContext = async ({ caseId, env = process.env }) => {
  const runId = runIdOfCaseId(caseId);
  if (!runId) return fail(`not a caseId: ${JSON.stringify(caseId)}`);
  const refused = sessionError(caseId, env);
  if (refused) return fail(refused);
  const dataRoot = await canonical(resolveMainRepoRoot({ cwd: HERE, env }));
  const runDir = await runOf(dataRoot, runId);
  if (!runDir) return fail(`no run ${runId} in the data root ${dataRoot}`);
  const profileId = runId.split(':')[0];
  const profile = await profileOf(profileId, env);
  if (!profile) return fail(`profile ${profileId} has no testRepo.path / testRepo.branch / ci`);
  const kase = await readJson(join(runDir, 'cases', `${slug(caseId)}.json`));
  if (kase?.caseId !== caseId || !kase.job || !Number.isInteger(kase.build?.number)) return fail(`no case ${caseId} with a job and a build in ${runDir}`);
  const caseKey = caseId.slice(runId.length + 1);
  return {
    ok: true,
    context: {
      dataRoot, caseId, caseKey, tcId: caseKey.slice(caseKey.lastIndexOf(':') + 1), job: kase.job, build: kase.build.number,
      runId, profileId, runDir, fixDir: fixDirOf(runDir, caseId),
      worktree: fixWorktreeOf(dataRoot, profileId, caseKey), pushRecord: fixPushRecordOf(dataRoot, profileId, caseKey),
      branch: fixBranchOf(profileId, caseKey), repo: profile.repo, baseBranch: profile.baseBranch, base: `origin/${profile.baseBranch}`, ci: profile.ci,
      console: consoleOf(runDir, kase.job, kase.build.number),
    },
  };
};

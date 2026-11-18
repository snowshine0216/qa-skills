// `run --profile <id> [--date YYYY-MM-DD] [--dry-run]`: validate (no I/O), resolve
// the data root, take the per-profile lock, allocate the run folder, run to
// `rendered` (QE name from AUTOMATION_REVIEW_QE, omitted when unset). Returns the one-line result body; exit 0 ok, 1 usage/validation,
// 2 environment (network, lock).
import { mkdtemp } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { createJenkinsIo } from '../io/jenkinsIo.mjs'
import { executeRun } from '../runstate/execute.mjs'
import { loadOtherProfiles, loadProfile, PROFILES_DIR } from '../runstate/loadProfile.mjs'
import { withProfileLock } from '../runstate/lock.mjs'
import { expandHome } from '../runstate/profile.mjs'
import { allocateRun, reviewDateIn } from '../runstate/runId.mjs'
import { createFsIo, listNames } from '../runstate/runFolder.mjs'
import { parseRunArgs, RUN_USAGE } from './args.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))

const defaults = (deps) => ({
  env: process.env,
  now: () => new Date(),
  home: homedir(),
  profilesDir: PROFILES_DIR,
  makeJenkinsIo: (profile, env) => createJenkinsIo({ ci: profile.ci, proxy: profile.network.proxy, env }),
  fsIo: createFsIo(),
  ...deps,
})

const withHome = (profile, home) => ({ ...profile, testRepo: { ...profile.testRepo, path: expandHome(profile.testRepo.path, home) } })

const dataRootFor = (dryRun, env) =>
  dryRun ? mkdtemp(join(tmpdir(), 'automation-review-dry-')) : Promise.resolve(resolveMainRepoRoot({ cwd: HERE, env }))

const runLocked = (d, plan) => async ({ holder, setRunId }) => {
  const alloc = allocateRun(plan.profile.id, plan.reviewDate, await listNames(plan.profileDir))
  const runDir = join(plan.profileDir, alloc.folder)
  await setRunId(alloc.runId)
  const io = { jenkins: d.makeJenkinsIo(plan.profile, d.env), fs: d.fsIo }
  const lock = { pid: holder.pid, host: holder.host, acquiredAt: holder.acquiredAt }
  const others = await loadOtherProfiles(plan.profile.id, d.profilesDir)
  const qe = d.env.AUTOMATION_REVIEW_QE || undefined
  const result = await executeRun({ profile: plan.profile, others, runDir, runId: alloc.runId, reviewDate: plan.reviewDate, io, clock: d.now, lock, qe, renderRun: d.renderRun })
  const where = { command: 'run', dryRun: plan.dryRun, dataRoot: plan.dataRoot, runId: alloc.runId, runDir, state: result.run.state }
  if (result.envError) return { exitCode: 2, error: 'ENVIRONMENT', message: result.envError, ...where }
  if (result.renderErrors) return { exitCode: 1, error: 'RENDER_FAILED', errors: result.renderErrors, ...where, ...result.report }
  return { exitCode: 0, ...where, ...result.report }
}

export const runCommand = async (argv, deps = {}) => {
  const d = defaults(deps)
  const parsed = parseRunArgs(argv)
  if (!parsed.ok) return { exitCode: 1, error: 'USAGE', errors: parsed.errors, usage: RUN_USAGE }
  const loaded = await loadProfile(parsed.args.profile, d.profilesDir)
  if (!loaded.ok) return { exitCode: 1, error: loaded.error, errors: loaded.errors }
  const profile = withHome(loaded.profile, d.home)
  const reviewDate = parsed.args.date ?? reviewDateIn(d.now(), profile.timeZone)
  const dataRoot = await dataRootFor(parsed.args.dryRun, d.env)
  const profileDir = join(dataRoot, 'output', 'automation-review', profile.id)
  const plan = { profile, reviewDate, dataRoot, profileDir, dryRun: parsed.args.dryRun }
  const locked = await withProfileLock(profileDir, profile.id, runLocked(d, plan))
  if (locked.held) return { exitCode: 2, error: 'LOCK_HELD', message: `profile ${profile.id} is locked by another run`, holder: locked.holder }
  return locked.value
}

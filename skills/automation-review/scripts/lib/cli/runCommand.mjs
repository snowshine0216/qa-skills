// `run --profile <id> [--date YYYY-MM-DD] [--dry-run] [--no-judge]`: validate (profile, rule pack;
// an invalid pack exits 1 before any run I/O), resolve the data root and read its
// known-issue registry (missing = empty; invalid = exit 1 before any run I/O), resolve
// the data root, take the per-profile lock, allocate the run folder, run to
// `awaiting-judgment` when cases are pending (the body carries `spawnManifest` and `resume`;
// run.mjs prints them as SPAWN_MANIFEST: / RESUME: lines) or to `rendered` (`--no-judge`, or
// nothing pending; no synthesis then; QE name from AUTOMATION_REVIEW_QE, omitted when unset),
// followed by the publish copy (runstate/publishPhase.mjs; never for --dry-run, which run.json
// records as dryRun). Returns the one-line result body; exit 0 ok, 1 usage/validation,
// 2 environment (network, lock, publish checksum mismatch).
// TEST SEAM: with TEST_SPAWN_OUTPUT_MODE exactly 'materialize', a run that stops for a dispatch
// writes stub outputs in-process (judge: judgment/materialize.mjs; synth: its stub) and continues
// through `resume` after the lock is released, round by round (judge, then synth), so a pipeline
// test reaches `rendered` without an agent.
import { mkdtemp, readFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { createJenkinsIo } from '../io/jenkinsIo.mjs'
import { createGitIo } from '../io/gitIo.mjs'
import { createSpectreIo } from '../io/spectreIo.mjs'
import { existsSync } from 'node:fs'
import { SIGNAL_IDS, adapter } from '../adapters/wdio-jenkins/index.mjs'
import { loadPack } from '../rules/pack.mjs'
import { readRegistryFile } from '../io/registryIo.mjs'
import { executeRun } from '../runstate/execute.mjs'
import { loadOtherProfiles, loadProfile, PROFILES_DIR } from '../runstate/loadProfile.mjs'
import { withProfileLock } from '../runstate/lock.mjs'
import { expandHome } from '../runstate/profile.mjs'
import { allocateRun, reviewDateIn } from '../runstate/runId.mjs'
import { createFsIo, listNames, writeJsonAtomic } from '../runstate/runFolder.mjs'
import { isMaterializeMode } from '../judgment/materialize.mjs'
import { writeMaterializedOutputs } from '../judgment/outputIo.mjs'
import { writeMaterializedSynth } from '../judgment/synthIo.mjs'
import { publishBody, publishRun } from '../runstate/publishPhase.mjs'
import { parseRunArgs, RUN_USAGE } from './args.mjs'
import { resumeCommand } from './resumeCommand.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(HERE, '..', '..', '..')

const defaults = (deps) => ({
  env: process.env,
  now: () => new Date(),
  home: homedir(),
  profilesDir: PROFILES_DIR,
  makeJenkinsIo: (profile, env) => createJenkinsIo({ ci: profile.ci, proxy: profile.network.proxy, env }),
  // No clone at the profile path → no git io; cases keep "need spec source" reasons.
  makeGitIo: (profile, env) => (existsSync(profile.testRepo.path) ? createGitIo({ repoPath: profile.testRepo.path, env }) : null),
  // Spectre through the profile proxy; downloads only inside this run's folder.
  makeSpectreIo: (profile, runDir) => createSpectreIo({ proxy: profile.network.proxy, baseUrl: profile.spectre.baseUrl, root: runDir }),
  fsIo: createFsIo(),
  packPath: join(SKILL_ROOT, adapter.rulePack),
  ...deps,
})

const withHome = (profile, home) => ({ ...profile, testRepo: { ...profile.testRepo, path: expandHome(profile.testRepo.path, home) } })

const dataRootFor = (dryRun, env) =>
  dryRun ? mkdtemp(join(tmpdir(), 'automation-review-dry-')) : Promise.resolve(resolveMainRepoRoot({ cwd: HERE, env }))

const runLocked = (d, plan) => async ({ holder, setRunId }) => {
  const alloc = allocateRun(plan.profile.id, plan.reviewDate, await listNames(plan.profileDir))
  const runDir = join(plan.profileDir, alloc.folder)
  await setRunId(alloc.runId)
  const git = d.makeGitIo(plan.profile, d.env)
  const spectre = d.makeSpectreIo(plan.profile, runDir)
  const io = { jenkins: d.makeJenkinsIo(plan.profile, d.env), fs: d.fsIo, spectre, ...(git ? { git } : {}) }
  const lock = { pid: holder.pid, host: holder.host, acquiredAt: holder.acquiredAt }
  const others = await loadOtherProfiles(plan.profile.id, d.profilesDir)
  const qe = d.env.AUTOMATION_REVIEW_QE || undefined
  const result = await executeRun({ profile: plan.profile, others, runDir, runId: alloc.runId, reviewDate: plan.reviewDate, dataRoot: plan.dataRoot, io, clock: d.now, lock, rules: plan.rules, registry: plan.registry, qe, renderRun: d.renderRun, noJudge: plan.noJudge, judgeAgentPath: d.judgeAgentPath, dryRun: plan.dryRun })
  const where = { command: 'run', dryRun: plan.dryRun, dataRoot: plan.dataRoot, runId: alloc.runId, runDir, state: result.run.state }
  if (result.envError) return { exitCode: 2, error: 'ENVIRONMENT', message: result.envError, ...where }
  if (result.renderErrors) return { exitCode: 1, error: 'RENDER_FAILED', errors: result.renderErrors, ...where, ...result.report }
  if (result.spawnManifest) return { exitCode: 0, ...where, ...result.report, judgment: result.judgment, spawnManifest: result.spawnManifest, resume: result.resume }
  const p = await publishRun({ runDir, profile: plan.profile, env: d.env, home: d.home }, result.run)
  await writeJsonAtomic(join(runDir, 'run.json'), p.run)
  return { exitCode: 0, ...where, ...result.report, ...publishBody(p) }
}

// The rule pack is read and validated before any run I/O: an invalid pack stops with exit 1.
const readPack = async (packPath, adapterId) => {
  const text = await readFile(packPath, 'utf8').catch((error) => ({ error }))
  if (text.error) return { ok: false, errors: [`pack: cannot read ${packPath} (${text.error.code ?? text.error.message})`] }
  return { ...loadPack(text, { signalIds: SIGNAL_IDS, adapter: adapterId }), path: adapter.rulePack }
}

export const runCommand = async (argv, deps = {}) => {
  const d = defaults(deps)
  const parsed = parseRunArgs(argv)
  if (!parsed.ok) return { exitCode: 1, error: 'USAGE', errors: parsed.errors, usage: RUN_USAGE }
  const loaded = await loadProfile(parsed.args.profile, d.profilesDir)
  if (!loaded.ok) return { exitCode: 1, error: loaded.error, errors: loaded.errors }
  const profile = withHome(loaded.profile, d.home)
  const rules = await readPack(d.packPath, profile.adapter)
  if (!rules.ok) return { exitCode: 1, error: 'INVALID_PACK', errors: rules.errors }
  const reviewDate = parsed.args.date ?? reviewDateIn(d.now(), profile.timeZone)
  const dataRoot = await dataRootFor(parsed.args.dryRun, d.env)
  const registry = await readRegistryFile(dataRoot)
  if (!registry.ok) return { exitCode: 1, error: 'INVALID_REGISTRY', path: registry.path, errors: registry.errors }
  const profileDir = join(dataRoot, 'output', 'automation-review', profile.id)
  const plan = { profile, reviewDate, dataRoot, profileDir, dryRun: parsed.args.dryRun, noJudge: parsed.args.noJudge, rules, registry: registry.loaded }
  const locked = await withProfileLock(profileDir, profile.id, runLocked(d, plan))
  if (locked.held) return { exitCode: 2, error: 'LOCK_HELD', message: `profile ${profile.id} is locked by another run`, holder: locked.holder }
  if (locked.value.spawnManifest && isMaterializeMode(d.env)) return materializeAndResume(d, locked.value)
  return locked.value
}

// TEST SEAM only (isMaterializeMode): stub outputs for each manifest, then resume in-process,
// until the run stops asking for a dispatch (judge, then synth; at most MAX_ROUNDS).
const MAX_ROUNDS = 4
const writeStubs = (runDir, manifest) =>
  (manifest.kind === 'SynthManifest' ? writeMaterializedSynth(runDir) : writeMaterializedOutputs(runDir, manifest))

const materializeRounds = async (d, runDir, body, done, round) => {
  if (!body.spawnManifest || round >= MAX_ROUNDS) return { body, done }
  const manifest = JSON.parse(await readFile(body.spawnManifest, 'utf8'))
  const written = await writeStubs(runDir, manifest)
  const key = manifest.kind === 'SynthManifest' ? 'synth' : 'requests'
  const resumed = await resumeCommand(['--run', runDir], d)
  return materializeRounds(d, runDir, resumed, { ...done, [key]: (done[key] ?? 0) + written }, round + 1)
}

const materializeAndResume = async (d, ran) => {
  const { body, done } = await materializeRounds(d, ran.runDir, ran, {}, 0)
  const { spawnManifest, resume, ...report } = ran
  return { ...report, ...body, command: 'run', materialized: done }
}

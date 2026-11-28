// `run --profile <id> [--date YYYY-MM-DD] [--platform-version <v>] [--allow-pending] [--dry-run] [--no-judge]`: validate (profile, rule pack;
// an invalid pack exits 1 before any run I/O), resolve the data root and read its
// known-issue, approvals and outcomes registries (missing = empty; invalid = exit 1 before any run I/O), take the
// per-profile lock, select the round (round.mjs: ROUND_ALREADY_REVIEWED / ROUND_PENDING / NO_ROUND end here, exit 0,
// no run folder), allocate the run folder, stamp the session start (a stamp failure is a run
// warning), run to `awaiting-judgment` when cases are pending (the body carries `spawnManifest`
// and `resume`; run.mjs prints them as SPAWN_MANIFEST: / RESUME: lines) or to `rendered`
// (`--no-judge`, or nothing pending; no synthesis then; QE name from AUTOMATION_REVIEW_QE,
// omitted when unset), followed by canonical report verification (skipped for --dry-run, which run.json
// records as dryRun), the handoff (rendered → handed-off: handoff/ packets + QUEUE.md) and the
// session end stamp. Returns the one-line result body; exit 0 ok,
// 1 usage/validation, 2 environment (network, lock, publish checksum mismatch).
// TEST SEAM: with TEST_SPAWN_OUTPUT_MODE exactly 'materialize', a run that stops for a dispatch
// writes stub outputs in-process (judge: judgment/materialize.mjs; synth: its stub) and continues
// through `resume` after the lock is released, round by round (judge, then synth), so a pipeline
// test reaches `handed-off` without an agent.
import { mkdir, mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { readRegistryFile } from '../io/registryIo.mjs'
import { executeRun } from '../runstate/execute.mjs'
import { isDirectDescendant } from '../runstate/dataRoot.mjs'
import { preselectRound } from '../runstate/roundPreselect.mjs'
import { roundSkipBody } from './roundResult.mjs'
import { loadProfile } from '../runstate/loadProfile.mjs'
import { withProfileLock } from '../runstate/lock.mjs'
import { allocateRun, reviewDateIn } from '../runstate/runId.mjs'
import { listNames } from '../runstate/runFolder.mjs'
import { withMetricsIfHandedOff } from '../metrics/endStep.mjs'
import { stampEndIfHandedOff, stampStart, withWarnings } from '../runstate/stamps.mjs'
import { readApprovals } from '../handoff/io.mjs'
import { readOutcomes } from '../outcomes/events.mjs'
import { isMaterializeMode } from '../judgment/materialize.mjs'
import { writeMaterializedOutputs } from '../judgment/outputIo.mjs'
import { writeMaterializedSynth } from '../judgment/synthIo.mjs'
import { parseRunArgs, RUN_USAGE } from './args.mjs'
import { resumeCommand } from './resumeCommand.mjs'
import { readPack, runDefaults, withHome } from './runDeps.mjs'
import { resultBody } from './runResult.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))

const dataRootFor = (dryRun, env) =>
  dryRun ? mkdtemp(join(tmpdir(), 'automation-review-dry-')) : Promise.resolve(resolveMainRepoRoot({ cwd: HERE, env }))

const makeIo = (d, plan, runDir) => {
  const git = d.makeGitIo(plan.profile, d.env)
  return { jenkins: d.makeJenkinsIo(plan.profile, d.env), fs: d.fsIo, spectre: d.makeSpectreIo(plan.profile, runDir), ...(git ? { git } : {}) }
}

const runContext = (d, plan, { runDir, runId, holder, warnings, io, preselected }) => ({
    profile: plan.profile, runDir, runId, reviewDate: plan.reviewDate,
    dataRoot: plan.dataRoot, io, clock: d.now, lock: { pid: holder.pid, host: holder.host, acquiredAt: holder.acquiredAt },
    rules: plan.rules, registry: plan.registry, qe: d.env.AUTOMATION_REVIEW_QE || undefined, renderRun: d.renderRun,
    noJudge: plan.noJudge, judgeAgentPath: d.judgeAgentPath, dryRun: plan.dryRun, warnings, afterStateSaved: d.afterStateSaved,
    env: d.env, home: d.home, preselected, saveCredentials: d.saveCredentials,
})

// The round is selected before the folder is allocated: nothing to review (already reviewed, still pending, no
// round) returns its body and writes no run folder. A Jenkins failure goes on to the run, which records it.
const runLocked = (d, plan) => async ({ holder, setRunId }) => {
  const preselected = await preselectRound({ profile: plan.profile, io: { jenkins: d.makeJenkinsIo(plan.profile, d.env) }, profileDir: plan.profileDir, platformVersion: plan.platformVersion })
  const skip = preselected.error ? null : roundSkipBody(preselected.round, plan.profile.pipeline ?? plan.profile.id)
  if (skip) return skip
  const alloc = allocateRun(plan.profile.id, plan.reviewDate, await listNames(plan.profileDir))
  const runDir = join(plan.profileDir, alloc.folder)
  await setRunId(alloc.runId)
  await mkdir(runDir, { recursive: true })
  const started = await stampStart(d.stampIo, runDir)
  const ctx = runContext(d, plan, { runDir, runId: alloc.runId, holder, warnings: started, io: makeIo(d, plan, runDir), preselected })
  const result = await executeRun(ctx)
  const where = { command: 'run', dryRun: plan.dryRun, dataRoot: plan.dataRoot, runId: alloc.runId, runDir, state: result.run.state }
  const body = await resultBody(ctx, result, where)
  const stamped = [...started, ...(await stampEndIfHandedOff(d.stampIo, runDir, body))]
  return withMetricsIfHandedOff({ runDir, dataRoot: plan.dataRoot, env: d.env, now: d.now }, withWarnings(body, stamped))
}

export const runCommand = async (argv, deps = {}) => {
  const d = runDefaults(deps)
  const parsed = parseRunArgs(argv)
  if (!parsed.ok) return { exitCode: 1, error: 'USAGE', errors: parsed.errors, usage: RUN_USAGE }
  const loaded = await loadProfile(parsed.args.profile, d.profilesDir)
  if (!loaded.ok) return { exitCode: 1, error: loaded.error, errors: loaded.errors }
  const profile = withHome(loaded.profile, d.home)
  const rules = await readPack(d.packPath, profile.adapter)
  if (!rules.ok) return { exitCode: 1, error: 'INVALID_PACK', errors: rules.errors }
  const reviewDate = parsed.args.date ?? reviewDateIn(d.now(), profile.timeZone)
  const dataRoot = await dataRootFor(parsed.args.dryRun, d.env)
  const profileDir = join(dataRoot, 'output', 'automation-review', profile.id)
  if (!(await isDirectDescendant(dataRoot, profileDir))) {
    return { exitCode: 2, error: 'OUTPUT_ROOT_RELOCATED', message: `${profileDir} contains a symbolic link outside the primary output path` }
  }
  const registry = await readRegistryFile(dataRoot)
  if (!registry.ok) return { exitCode: 1, error: 'INVALID_REGISTRY', path: registry.path, errors: registry.errors }
  const approvals = await readApprovals(dataRoot)
  if (!approvals.ok) return { exitCode: 1, error: 'INVALID_APPROVALS', path: approvals.path, errors: approvals.errors }
  const outcomes = await readOutcomes(dataRoot)
  if (!outcomes.ok) return { exitCode: 1, error: 'INVALID_OUTCOMES', path: outcomes.path, errors: outcomes.errors }
  const plan = { profile, reviewDate, dataRoot, profileDir, dryRun: parsed.args.dryRun, noJudge: parsed.args.noJudge, platformVersion: parsed.args.platformVersion, rules, registry: registry.loaded }
  const locked = await withProfileLock(profileDir, profile.id, runLocked(d, plan))
  if (locked.held) return { exitCode: 2, error: 'LOCK_HELD', message: `profile ${profile.id} is locked by another run`, holder: locked.holder }
  if (locked.value.spawnManifest && isMaterializeMode(d.env)) return materializeAndResume(d, locked.value)
  return locked.value
}

// TEST SEAM only (isMaterializeMode): stub outputs for each manifest, then resume in-process,
// until the run stops asking for a dispatch (judge, then synth; at most MAX_ROUNDS).
const MAX_ROUNDS = 4
const isSynthManifest = (manifest) => manifest.kind === 'SynthManifest' || manifest.kind === 'SynthRepairManifest'
const writeStubs = (runDir, manifest) =>
  (isSynthManifest(manifest) ? writeMaterializedSynth(runDir) : writeMaterializedOutputs(runDir, manifest))

const materializeRounds = async (d, runDir, body, done, round) => {
  if (!body.spawnManifest || round >= MAX_ROUNDS) return { body, done }
  const manifest = JSON.parse(await readFile(body.spawnManifest, 'utf8'))
  const written = await writeStubs(runDir, manifest)
  const key = isSynthManifest(manifest) ? 'synth' : 'requests'
  const resumed = await resumeCommand(['--run', runDir], d)
  return materializeRounds(d, runDir, resumed, { ...done, [key]: (done[key] ?? 0) + written }, round + 1)
}

const materializeAndResume = async (d, ran) => {
  const { body, done } = await materializeRounds(d, ran.runDir, ran, {}, 0)
  const { spawnManifest, resume, ...report } = ran
  return { ...report, ...body, command: 'run', materialized: done }
}

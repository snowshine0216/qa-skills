// `resume` of a run that stopped at gathered, extracted or decided-by-rules (a crash, a closed
// laptop): read that state's inputs back from the run folder and check them first (a missing or
// invalid file is exit 1 INVALID_RUN_FILES, never silently redone), rebuild the run context
// (rule pack, refused when its sha differs from run.json versions.pack; registry; outcomes.jsonl
// (invalid = exit 1: a resume from gathered or extracted appends clearance events); test-repo git
// io; --no-judge and --dry-run from run.json), then continue
// with the steps `run` uses (runstate/execute.mjs continueFrom*). Nothing is fetched again:
//   gathered          gathered.json + its console and spec files (sha256-checked), snapshot.json
//   extracted         snapshot.json, cases/*.json (validated), the invalid cases from run.json
//   decided-by-rules  snapshot.json, cases/*.json, rules.json (pending, expired known entries)
import { join } from 'node:path'
import { validateCase } from '../../../../../lib/qa-review/index.mjs'
import { readRegistryFile } from '../io/registryIo.mjs'
import { readOutcomes } from '../outcomes/events.mjs'
import { continueFromDecided, continueFromExtracted, continueFromGathered } from '../runstate/execute.mjs'
import { GATHERED_FILE, readGathered } from '../runstate/gatherStore.mjs'
import { rulesReport } from '../runstate/report.mjs'
import { readCases, readJsonOrNull } from '../runstate/runFiles.mjs'
import { readPack } from './runDeps.mjs'
import { resultBody } from './runResult.mjs'
import { where } from './resumeSteps.mjs'

export const STORED_STATES = Object.freeze(['gathered', 'extracted', 'decided-by-rules'])

// A dry run's data root is its own temp folder (<dataRoot>/output/automation-review/<profile>/<folder>);
// every other run's comes with the resume context (the env's data root, checked by openRun).
const dryRunDataRoot = (runDir) => join(runDir, '..', '..', '..', '..')

const readSnapshots = async (runDir) => {
  const snapshots = await readJsonOrNull(join(runDir, 'snapshot.json'))
  return Array.isArray(snapshots) ? { snapshots, errors: [] } : { errors: ['snapshot.json missing or unreadable'] }
}

const readValidCases = async (runDir) => {
  const cases = await readCases(runDir).catch((error) => ({ error }))
  if (cases.error) return { errors: [`cases: ${cases.error.message}`] }
  const errors = cases.flatMap((c) => validateCase(c).errors.map((e) => `cases: ${c.caseId}: ${e}`))
  return { cases, errors }
}

const fromGathered = async (ctx, run) => {
  const [g, s] = await Promise.all([readGathered(ctx.runDir), readSnapshots(ctx.runDir)])
  const errors = [...(g.ok ? [] : g.errors), ...s.errors]
  if (errors.length > 0) return { invalid: errors }
  return continueFromGathered(ctx, run, { snapshots: s.snapshots, gathered: g.gathered })
}

const fromExtracted = async (ctx, run) => {
  const [s, c, stored] = await Promise.all([readSnapshots(ctx.runDir), readValidCases(ctx.runDir), readJsonOrNull(join(ctx.runDir, GATHERED_FILE))])
  const errors = [...s.errors, ...c.errors]
  if (errors.length > 0) return { invalid: errors }
  const invalid = run.errors.filter((e) => e.startsWith('invalid case '))
  // The stored gather (texts not needed) feeds only the counts of the result line.
  const gathered = Array.isArray(stored?.raws) ? stored : null
  return continueFromExtracted(ctx, run, { snapshots: s.snapshots, gathered, cases: c.cases, invalid })
}

const fromDecided = async (ctx, run) => {
  const [s, c, rules] = await Promise.all([readSnapshots(ctx.runDir), readValidCases(ctx.runDir), readJsonOrNull(join(ctx.runDir, 'rules.json'))])
  const errors = [...s.errors, ...c.errors, ...(Array.isArray(rules?.pending) ? [] : ['rules.json missing or unreadable'])]
  if (errors.length > 0) return { invalid: errors }
  const report = { rules: rulesReport(c.cases, rules.pending), ...(ctx.noJudge ? { noJudge: true } : {}) }
  return continueFromDecided(ctx, run, { snapshots: s.snapshots, cases: c.cases, pending: rules.pending, expiredKnown: rules.known?.expired ?? [], report })
}

const STEPS = Object.freeze({ gathered: fromGathered, extracted: fromExtracted, 'decided-by-rules': fromDecided })

const storedContext = async (d, base, run) => {
  const rules = await readPack(d.packPath, base.profile.adapter)
  if (!rules.ok) return { error: { exitCode: 1, error: 'INVALID_PACK', errors: rules.errors } }
  if (run.versions?.pack && run.versions.pack !== rules.sha) {
    return { error: { exitCode: 1, error: 'PACK_CHANGED', message: `the rule pack changed since this run started (run ${run.versions.pack}, now ${rules.sha}); start a new run` } }
  }
  const dataRoot = run.dryRun === true ? dryRunDataRoot(base.runDir) : base.dataRoot
  const registry = await readRegistryFile(dataRoot)
  if (!registry.ok) return { error: { exitCode: 1, error: 'INVALID_REGISTRY', path: registry.path, errors: registry.errors } }
  const outcomes = await readOutcomes(dataRoot)
  if (!outcomes.ok) return { error: { exitCode: 1, error: 'INVALID_OUTCOMES', path: outcomes.path, errors: outcomes.errors } }
  const git = d.makeGitIo(base.profile, d.env)
  return {
    ctx: {
      ...base, runId: run.runId, reviewDate: run.reviewDate, dataRoot, rules, registry: registry.loaded, io: { fs: d.fsIo, ...(git ? { git } : {}) },
      noJudge: run.noJudge === true, dryRun: run.dryRun === true, judgeAgentPath: d.judgeAgentPath,
    },
  }
}

/**
 * @param {object} d the command deps (runDeps.runDefaults)
 * @param {{ runDir, profile, clock, env, home, qe?, renderRun?, afterStateSaved? }} base the resume context
 */
export const resumeStored = async (d, base, run) => {
  const built = await storedContext(d, base, run)
  if (built.error) return { ...built.error, ...where(base.runDir, run) }
  return resultBody(built.ctx, await STEPS[run.state](built.ctx, run), where(base.runDir, run))
}

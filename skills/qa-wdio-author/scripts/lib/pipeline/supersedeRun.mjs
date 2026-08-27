import { join } from 'node:path'
import { nowIso, readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { runsRootFor } from '../../../../../lib/run-trace/layout.mjs'
import { listRuns } from '../../../../../lib/run-trace/runRegistry.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { UsageError } from '../cli/parseArgs.mjs'

const SUPERSEDE_REASON = 'supersede-run'

export function closeSupersededRun(run, { timestamp, reason = SUPERSEDE_REASON } = {}) {
  return {
    ...run,
    finalized_at: run.finalized_at || timestamp,
    superseded: {
      reason,
      timestamp,
      successor_run_id: run.superseded?.successor_run_id ?? null,
    },
  }
}

export function linkSupersededSuccessor(run, successorRunId) {
  return {
    ...run,
    superseded: {
      ...run.superseded,
      successor_run_id: successorRunId,
    },
  }
}

export function successorProvenance({ supersededRunId, timestamp, reason = SUPERSEDE_REASON }) {
  return { superseded_run_id: supersededRunId, reason, timestamp }
}

export async function supersedeNamedRun({ mainRoot, skill, feature, runId, timestamp = nowIso() }) {
  const { runs, error } = listRuns({ runsRoot: runsRootFor(mainRoot, skill, feature) })
  if (error) throw new UsageError(error)
  const match = runs.find((entry) => entry.runId === runId)
  if (!match) throw new UsageError(`unknown --supersede-run: ${runId}`)
  const current = await readJson(join(match.runDir, 'run.json'), null)
  if (!current) throw new UsageError(`unknown --supersede-run: ${runId}`)
  const closed = closeSupersededRun(current, { timestamp })
  await writeJsonAtomic(join(match.runDir, 'run.json'), closed)
  return { runDir: match.runDir, run: closed, timestamp, reason: SUPERSEDE_REASON, id: runId }
}

export async function prepareSupersede(parsed, env, skill) {
  const id = String(parsed.supersedeRun || '').trim()
  if (!id) return null
  if (parsed.resume) throw new UsageError('--supersede-run cannot be combined with --resume')
  return supersedeNamedRun({
    mainRoot: resolveMainRepoRoot({ env }),
    skill,
    feature: parsed.feature,
    runId: id,
  })
}

export async function linkSuccessorRun({ runDir, successorRunId }) {
  const current = await readJson(join(runDir, 'run.json'), null)
  if (!current) return
  await writeJsonAtomic(join(runDir, 'run.json'), linkSupersededSuccessor(current, successorRunId))
}

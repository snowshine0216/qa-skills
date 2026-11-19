// Judge preparation: decided-by-rules → awaiting-judgment. Writes the frozen judge
// inputs and the spawn manifest (judgment/io.mjs), records them in run.json and stops:
// the orchestrator dispatches the manifest and runs `resume`. No phase entry is added
// here (the summary's `judge` phase spans dispatch, so resume records it from
// run.judgment.preparedAt); the trace opens `judge` here and resume closes it. Nothing is rendered.
import { judgeContext } from '../adapters/wdio-jenkins/index.mjs'
import { MANIFEST_FILE, resumeCommand } from '../judgment/manifest.mjs'
import { prepareJudgment } from '../judgment/io.mjs'
import { transition, withFields } from './state.mjs'
import { phaseTracer } from './measure.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')

/** Judge when cases are pending, unless `run --no-judge`. */
export const shouldJudge = ({ noJudge }, pending) => noJudge !== true && pending.length > 0

/**
 * @param {{ runDir, runId, clock, judgeAgentPath?, contextOf? }} ctx
 * @returns {Promise<{ run, report, spawnManifest, resume }>}
 */
export const judgePhase = async (ctx, run, { cases, pending }) => {
  const preparedAt = isoNow(ctx.clock)
  phaseTracer(ctx.runDir, ctx.runId ?? run.runId)('judge', 'open', preparedAt)
  const ids = new Set(pending.map((p) => p.caseId))
  const prepared = await prepareJudgment({
    runDir: ctx.runDir, runId: ctx.runId ?? run.runId, cases: cases.filter((c) => ids.has(c.caseId)),
    contextOf: ctx.contextOf ?? judgeContext, ...(ctx.judgeAgentPath ? { agentPath: ctx.judgeAgentPath } : {}),
  })
  const record = { preparedAt, manifest: MANIFEST_FILE, requests: prepared.manifest.requests.length, versions: prepared.report.versions }
  const next = transition(withFields(run, { judgment: record }), 'awaiting-judgment', isoNow(ctx.clock))
  if (!next.ok) throw new Error(next.error)
  return { run: next.run, report: prepared.report, spawnManifest: prepared.manifestPath, resume: resumeCommand(ctx.runDir) }
}

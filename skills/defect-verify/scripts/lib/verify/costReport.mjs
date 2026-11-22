// `report <RUN_DIR> [--json]` and the report part of `end`. I/O arrives through deps:
//   readTrace(runDir) -> trace records   loadSession(runDir) -> { runtime, sessionId, main, subagents }
//   writeFile(path, text)   isDir(path)   now() -> Date
// A report problem is a warning with exit 0: the cost report never blocks a run.
import { join } from 'node:path'
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs'
import { rollupCost } from '../../../../../lib/run-trace/usage/stepRollup.mjs'
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'
import { renderMarkdown, totalsLine } from '../cost/renderReport.mjs'
import { parseRunDir } from './runDir.mjs'

export const REPORT_JSON = 'cost_report.json'
export const REPORT_MD = 'cost_report.md'

const describe = (err) => (err instanceof Error ? err.message : String(err))
export const reportWarning = (err) => `defect-verify warning: cost report not written: ${describe(err)}\n`

// PURE: trace records + session usage -> rollup result with meta.
export const buildCostReport = ({ runDir, records, session, now, rates = LLM_RATE_AUTHORITY }) => {
  const steps = stepsFromTrace(records)
  const runWindow = { startedAt: session.startedAt ?? steps[0]?.openedAt ?? null, endedAt: session.endedAt ?? null }
  const rollup = rollupCost({ steps, main: session.main, subagents: session.subagents, rates, now, runWindow })
  const meta = { ...parseRunDir(runDir), runtime: session.runtime, sessionId: session.sessionId, generatedAt: now, rateAsOf: rollup.rateAsOf }
  return { ...rollup, meta }
}

export const writeCostReport = async (runDir, deps) => {
  const report = buildCostReport({
    runDir,
    records: await deps.readTrace(runDir),
    session: await deps.loadSession(runDir),
    now: deps.now().toISOString(),
  })
  const markdown = renderMarkdown(report, report.meta)
  await deps.writeFile(join(runDir, REPORT_JSON), `${JSON.stringify(report, null, 2)}\n`)
  await deps.writeFile(join(runDir, REPORT_MD), markdown)
  return { report, markdown }
}

// The totals line for `end`, or a warning. Never throws.
export const reportSummary = async (runDir, deps) => {
  try {
    const { report } = await writeCostReport(runDir, deps)
    return { stdout: `${totalsLine(report)}\n`, stderr: '' }
  } catch (err) {
    return { stdout: '', stderr: reportWarning(err) }
  }
}

export const runReport = async (args, deps) => {
  const [runDir] = args
  if (!parseRunDir(runDir) || !deps.isDir(runDir)) {
    return { code: 1, stdout: '', stderr: 'report needs an existing RUN_DIR like <MAIN>/output/defect-verify/<KEY>/<run>\n' }
  }
  try {
    const { report, markdown } = await writeCostReport(runDir, deps)
    const stdout = args.includes('--json') ? `${JSON.stringify(report, null, 2)}\n` : markdown
    return { code: 0, stdout, stderr: '' }
  } catch (err) {
    return { code: 0, stdout: '', stderr: reportWarning(err) }
  }
}

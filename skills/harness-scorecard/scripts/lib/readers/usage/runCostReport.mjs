// A defect-verify cost_report.json run (SPEC-verify-areview-cost §3 rule 3, §4.8). Pure.
// The report was written from every usage line in the run's window, so where another run's window
// overlaps (an unended run's window stays open up to now) its figures hold usage the session split
// gives to "(shared)" or to the other run. So the report only names the steps and gives their status,
// wall and gate-wait times; each step's tokens, USD and active time are the run's own, split by the trace
// windows (runSteps.mjs), matched to report steps by name in order. Split steps the report does not
// name ("(between steps)", "(shared)") follow it, so no usage the run owns is dropped.
import { runTotals } from './runSteps.mjs'

const USAGE_KEYS = ['tokens', 'byModel', 'usd', 'usdSource', 'subagents', 'aiMs']
const EMPTY_USAGE = Object.freeze({ tokens: { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 }, byModel: {}, usd: 0, usdSource: 'priced', subagents: [], aiMs: 0 })

const usageOf = (step) => Object.fromEntries(USAGE_KEYS.map((k) => [k, step[k]]))

// The index of the n-th split step named `name` (n = how many report steps of that name came before).
const matchIndex = (splitSteps, name, nth) => splitSteps.map((s, i) => (s.name === name ? i : -1)).filter((i) => i >= 0)[nth] ?? -1

const matched = (reportSteps, splitSteps) => reportSteps.map((step, i) => {
  const nth = reportSteps.slice(0, i).filter((s) => s.name === step.name).length
  return matchIndex(splitSteps, step.name, nth)
})

const finiteOr = (value, fallback) => (Number.isFinite(value) ? value : fallback)

// report: a cost_report.json ({ steps, totals }); split: traceRunSteps output ({ steps, windows }).
// → { steps, totals }: the report's steps with the split's usage, totals timed by the report.
export const reportRunSteps = (report, split) => {
  const at = matched(report.steps, split.steps)
  const named = report.steps.map((step, i) => ({ ...step, ...(at[i] >= 0 ? usageOf(split.steps[at[i]]) : EMPTY_USAGE) }))
  const rest = split.steps.filter((_, i) => !at.includes(i))
  const steps = [...named, ...rest]
  const totals = runTotals(steps, split.windows)
  return { steps, totals: { ...totals, wallMs: finiteOr(report.totals?.wallMs, totals.wallMs), gateWaitMs: finiteOr(report.totals?.gateWaitMs, totals.gateWaitMs) } }
}

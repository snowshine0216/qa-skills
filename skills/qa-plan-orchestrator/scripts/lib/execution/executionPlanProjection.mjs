// Pure projection from the authored plan to execution-campaign inputs.
// Out-of-scope/assumption stubs remain visible in the final Markdown and risk
// ledger, but they are explanations rather than runnable scenarios.
import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'

const isDispositionLayer = (scenario) => (
  /\bout of scope\b|\bassumptions\b/i.test(String(scenario?.category || ''))
)
const ROUTE_LINE_RE = /(?:^|\n)\s*[-*]?\s*Route:\s*\S+/i

const hasExecutionShape = (scenario) => (
  (Array.isArray(scenario?.matrix) && scenario.matrix.length > 0)
  || (Array.isArray(scenario?.steps) && scenario.steps.length > 0)
  || ROUTE_LINE_RE.test(String(scenario?.rawText ?? ''))
)

export const executionScenariosFromPlan = (planText) => (
  parseQaPlan(String(planText)).scenarios.filter(
    (scenario) => !isDispositionLayer(scenario) && hasExecutionShape(scenario),
  )
)

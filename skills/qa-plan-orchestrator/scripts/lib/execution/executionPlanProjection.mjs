// Pure projection from the authored plan to execution-campaign inputs.
// Out-of-scope/assumption stubs remain visible in the final Markdown and risk
// ledger, but they are explanations rather than runnable scenarios.
import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'

const isOutOfScope = (scenario) => /\bout of scope\b/i.test(String(scenario?.category || ''))

export const executionScenariosFromPlan = (planText) => (
  parseQaPlan(String(planText)).scenarios.filter((scenario) => !isOutOfScope(scenario))
)

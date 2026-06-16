export function buildFailureContext({ part, step, expected, actual, screenshot, consoleErrors = [] }) {
  const kind = step.handler ? `handler:${step.handler}` : `action:${step.action}`
  const target = step.handler ? (step.args ?? null) : (step.target ?? null)
  return { part, stepId: step.id, kind, target, expected, actual, screenshot, consoleErrors }
}

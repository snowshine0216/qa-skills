export function validateReferencePlan(planMarkdown) {
  const text = String(planMarkdown || '')
  const scenarioCount = (text.match(/^\s*[-*]\s*<P\d+>\s+.+$/gim) || []).length
  const errors = [
    [/^#?\s*Feature QA Plan\s*[—(]/m.test(text), 'missing_feature_plan_title'],
    [/^## Pre-Requisites\s*$/m.test(text), 'missing_pre_requisites'],
    [scenarioCount > 0, 'missing_executable_scenarios'],
  ].filter(([valid]) => !valid).map(([, error]) => error)
  return { valid: errors.length === 0, errors, scenarioCount }
}

const FAILED_OUTCOME_RE = /\b(?:operation|command|action|add|create|insert|copy|duplicate|move|drag|relocation|delete|deletion|remove|edit|save|update|rename|change|set|enable|disable|toggle|configure|configuration|format|setting|apply)\b[^.;\n]{0,60}\b(?:fails?|failed|is unsuccessful|does not succeed)\b|\b(?:operation|command|action|add|create|insert|copy|duplicate|move|drag|relocation|delete|deletion|remove|edit|save|update|rename|change|set|enable|disable|toggle|configure|configuration|permission)\b[^.;\n]{0,60}\b(?:is\s+)?(?:rejected|denied|blocked)\b|\b(?:error|failure)\s+(?:is\s+)?(?:shown|displayed|reported|returned|occurs|appears)\b|\b(?:not|never)\s+(?:added|created|inserted|copied|duplicated|moved|relocated|deleted|removed|edited|saved|updated|renamed|changed|set|enabled|disabled|configured)\b|\b(?:command|action|option)\s+(?:is\s+)?(?:disabled|unavailable)\b|\b(?:cannot|can't)\b/i
const GERUND_FAILED_OUTCOME_RE = /\b(?:adding|creating|inserting|copying|duplicating|moving|dragging|relocating|deleting|removing|editing|saving|updating|renaming|changing|setting|enabling|disabling|toggling|configuring|formatting|applying)\b[^.;\n]{0,60}\b(?:fails?|failed|is unsuccessful|does not succeed|is rejected|is denied|is blocked)\b/i
const NO_FAILURE_RE = /\b(?:no|without)\s+(?:[\w-]+\s+){0,2}(?:error|failure)s?\b/gi
const SUCCESS_RE = /\b(?:succeeds?|successful|completed?|arrives?|appears?|exists?)\b/i
const RELOCATION_ACTION_RE = /\b(?:mov|relocat|drag)/i
const RELOCATION_FAILED_STATE_RE = /\b(?:has|had)\s+no effect\b|\b(?:remains?|stays?)\b[^.;\n]{0,60}\b(?:source|original)\b/i
const MUTATION_FAMILIES = [
  [/\b(?:add|creat|insert)/i, /\b(?:add|creat|insert)/i],
  [/\b(?:mov|relocat|drag)/i, /\b(?:mov|relocat|drag|remov)/i],
  [/\b(?:cop|duplicat)/i, /\b(?:cop|duplicat)/i],
  [/\b(?:delet|remov)/i, /\b(?:delet|remov)/i],
  [/\b(?:edit)/i, /\b(?:edit)/i],
  [/\b(?:sav|updat)/i, /\b(?:sav|updat)/i],
  [/\b(?:renam)/i, /\b(?:renam)/i],
  [/\b(?:chang|configur|format|set|toggl|enabl|disabl|appl)/i,
    /\b(?:chang|configur|format|set|toggl|enabl|disabl|appl)/i],
]

const textOf = (value) => typeof value === 'string' ? value : ''
const textIndicatesFailure = (text) => {
  const sanitized = textOf(text).replace(NO_FAILURE_RE, 'success')
  return FAILED_OUTCOME_RE.test(sanitized) || GERUND_FAILED_OUTCOME_RE.test(sanitized)
}
const itemOutcomeText = (item) => [
  item?.expected_result, item?.expected, item?.description, item?.text,
].map(textOf).filter(Boolean).join(' ')
const itemText = (item) => [
  item?.action ?? item, item?.expected_result, item?.expected, item?.description, item?.text,
].map(textOf).filter(Boolean).join(' ')
const scenarioOutcomeText = (scenario) => [
  scenario.title, scenario.expected, scenario.notes,
].map(textOf).filter(Boolean).join(' ')
const relocationFails = (action, outcome) => (
  RELOCATION_ACTION_RE.test(action) && RELOCATION_FAILED_STATE_RE.test(outcome)
)
const clausesOf = (text) => textOf(text)
  .split(/(?:[.;\n]|\bbut\b|\bthen\b|\band\b|\bwhile\b)+/i)
  .map((clause) => clause.trim()).filter(Boolean)
const relatedFailure = (text, reference) => clausesOf(text)
  .some((clause) => reference?.test(clause) && textIndicatesFailure(clause))
const outcomeFailsFor = (action, outcome, reference) => {
  if (relocationFails(action, outcome) || relatedFailure(outcome, reference)) return true
  const clauses = clausesOf(outcome)
  if (clauses.some((clause) => reference?.test(clause) && SUCCESS_RE.test(clause))) return false
  const failures = clauses.filter((clause) => (
    !/\bunrelated\b/i.test(clause) && textIndicatesFailure(clause)
  ))
  return failures.length > 0
}

export const scenarioOutcomeFails = (scenario) => {
  const action = textOf(scenario.operation)
  const reference = MUTATION_FAMILIES.find(([actionRe]) => actionRe.test(action))?.[1]
  return outcomeFailsFor(action, scenarioOutcomeText(scenario), reference)
}

export function actionOutcomeFails(items, index, scenario) {
  const action = textOf(items[index]?.action ?? items[index])
  const reference = MUTATION_FAMILIES.find(([actionRe]) => actionRe.test(action))?.[1]
  const ownOutcome = itemOutcomeText(items[index])
  const nextOutcome = itemText(items[index + 1])
  return outcomeFailsFor(action, ownOutcome, reference)
    || relatedFailure(nextOutcome, reference)
    || relocationFails(action, nextOutcome)
    || outcomeFailsFor(action, scenarioOutcomeText(scenario), reference)
}

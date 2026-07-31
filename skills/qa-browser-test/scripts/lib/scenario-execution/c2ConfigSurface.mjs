const SURFACE_NOUN = '(?:configuration|config|properties|settings|dialog|panel|window|drawer|modal|editor|page|screen|surface|pane)'
const CONFIG_SURFACE_RE = /\b(?:configuration|config|properties|settings)\s+(?:dialog|panel|window|drawer|modal|editor|page|screen|surface|pane)\b|\b(?:dialog|panel|window|drawer|modal|editor|page|screen|surface|pane)\s+(?:for|of)\s+(?:configuration|config|properties|settings)\b/i
const SURFACE_REFERENCE_RE = new RegExp(`\\b${SURFACE_NOUN}\\b`, 'i')
const UNAVAILABLE_RE = /\b(?:absent|unavailable|disabled|blocked|denied|rejected|does not exist|cannot|can't)\b/i
const SAVE_UNAVAILABLE_RE = /\b(?:sav(?:e|ing)|changes?)\b[^.;\n]{0,60}\b(?:denied|rejected|blocked|unavailable|disabled|fails?|failed|returns?\s+an?\s+error)\b|\b(?:cannot|can't)\s+save\b|\bchanges?\b[^.;\n]{0,30}\b(?:not|never)\s+saved\b/i
const NO_AVAILABLE_RE = new RegExp(
  `\\bno\\s+${SURFACE_NOUN}\\b[^.;\\n]{0,100}\\b(?:available|visible|present|exists?)\\b`,
  'i',
)
const CATEGORY_RE = /\b(?:configuration|config|properties|settings)\b/i
const TYPE_RE = /\b(dialog|panel|window|drawer|modal|editor|page|screen|surface|pane)\b/gi

const textOf = (value) => typeof value === 'string' ? value : ''
const fieldsOf = (item) => [
  item?.action ?? item, item?.expected_result, item?.expected, item?.description, item?.text,
].map(textOf).filter(Boolean)
const clausesOf = (text) => text.split(/(?:[.;\n]|\band\b|\bbut\b|\bthen\b)+/i)
  .map((clause) => clause.trim()).filter(Boolean)
const evidenceOf = (item) => fieldsOf(item).flatMap(clausesOf)
const sectionsOf = (scenario) => [
  scenario.steps, scenario.setup_steps, scenario.checks,
].filter(Array.isArray)
const hasSurface = (text) => CONFIG_SURFACE_RE.test(text)
const surfaceUnavailable = (text) => (
  SURFACE_REFERENCE_RE.test(text) && (UNAVAILABLE_RE.test(text) || NO_AVAILABLE_RE.test(text))
)
const typesOf = (text) => new Set([...text.matchAll(TYPE_RE)].map((match) => match[1]))
const setsOverlap = (left, right) => [...left].some((value) => right.has(value))
const unavailableRefersTo = (surfaceText, outcomeText) => {
  if (/\bunrelated\b/i.test(outcomeText)) return false
  if (SAVE_UNAVAILABLE_RE.test(outcomeText)) return true
  if (!surfaceUnavailable(outcomeText)) return false
  if (CATEGORY_RE.test(outcomeText)) return true
  return setsOverlap(typesOf(surfaceText), typesOf(outcomeText))
}

const sectionHasUsableSurface = (items) => items.some((item, index) => {
  const evidence = evidenceOf(item)
  const outcomes = [...evidence, ...evidenceOf(items[index + 1])]
  return evidence.some((surfaceText) => hasSurface(surfaceText)
    && !surfaceUnavailable(surfaceText)
    && !outcomes.some((outcomeText) => unavailableRefersTo(surfaceText, outcomeText)))
})

export function scenarioHasConfigSurface(scenario = {}) {
  const scenarioItems = [
    scenario.id, scenario.title, scenario.operation, scenario.surface,
    scenario.layout, scenario.expected, scenario.notes,
  ].map(textOf).filter(Boolean)
  return sectionHasUsableSurface(scenarioItems)
    || sectionsOf(scenario).some(sectionHasUsableSurface)
}

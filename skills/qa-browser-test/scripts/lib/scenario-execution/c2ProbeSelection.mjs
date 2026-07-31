const MUTATING_OPERATION_RE = /^(?:add|create|insert|copy|duplicate|move|relocate|delete|remove|edit|rename|format|configure|change|update|set|save)\b/i
const MUTATING_TEXT_RE = /\b(?:add|create|insert|copy|duplicate|relocate|delete|remove|edit|rename|format|configure|change|update|save)(?:s|d|ing)?\b/i
const MOVED_OBJECT_RE = /\bmov(?:e|es|ed|ing)\s+(?:the|a|an|this|that|selected)?\s*(?:widget|object|selector|visual(?:ization)?|group|panel|chapter|document|dashboard|report|card|container)\b/i
const AUTHORING_RE = /\b(?:authoring|edit mode|design mode|dashboard editor|document editor)\b/i
const RELOCATION_OR_DELETION_RE = /\b(?:mov(?:e|es|ed|ing)|relocat(?:e|es|ed|ing)|delet(?:e|es|ed|ing)|remov(?:e|es|ed|ing))\b/i
const RELOCATABLE_OBJECT_RE = /\b(?:widget|object|selector|visual(?:ization)?|group|panel|chapter|document|dashboard|report|card|container)\b/i
const SOURCE_CONTAINER_RE = /\b(?:source|original)\s+(?:container|location|panel|chapter|page|folder|group|section)\b|\b(?:out of|from)\s+(?:the\s+)?(?:(?:source|original)\s+)?(?:container|panel|chapter|page|folder|group|section)\b/i
const CONFIG_SURFACE_RE = /\b(?:configuration|config|properties|settings)\s+(?:dialog|panel|window|drawer|modal|editor|page|screen|surface|pane)\b|\b(?:dialog|panel|window|drawer|modal|editor|page|screen|surface|pane)\s+(?:for|of)\s+(?:configuration|config|properties|settings)\b/i

const textOf = (value) => typeof value === 'string' ? value : ''

const stepText = (steps) => (Array.isArray(steps) ? steps : [])
  .flatMap((step) => [textOf(step?.action), textOf(step?.expected_result), textOf(step?.description)])
  .join(' ')

function scenarioText(scenario = {}) {
  return [
    scenario.id, scenario.title, scenario.operation, scenario.mode, scenario.surface,
    scenario.layout, scenario.expected, scenario.notes,
    stepText(scenario.steps), stepText(scenario.setup_steps), stepText(scenario.checks),
  ].map(textOf).filter(Boolean).join(' ')
}

export function scenarioMutates(scenario = {}) {
  const operation = textOf(scenario.operation).trim()
  const text = scenarioText(scenario)
  return MUTATING_OPERATION_RE.test(operation) || MUTATING_TEXT_RE.test(text) || MOVED_OBJECT_RE.test(text)
}

export function scenarioIsAuthoring(scenario = {}) {
  return textOf(scenario.mode).toLowerCase() === 'authoring' || AUTHORING_RE.test(scenarioText(scenario))
}

export function scenarioRelocatesOrDeletesFromSource(scenario = {}) {
  const text = scenarioText(scenario)
  return RELOCATION_OR_DELETION_RE.test(text)
    && RELOCATABLE_OBJECT_RE.test(text)
    && SOURCE_CONTAINER_RE.test(text)
}

export function scenarioHasConfigSurface(scenario = {}) {
  return CONFIG_SURFACE_RE.test(scenarioText(scenario))
}

export function selectC2Probes(scenario, enabled) {
  if (!enabled) return { undoRedo: false, residualSweep: false, configDialog: false }
  return {
    undoRedo: scenarioMutates(scenario) && scenarioIsAuthoring(scenario),
    residualSweep: scenarioRelocatesOrDeletesFromSource(scenario),
    configDialog: scenarioHasConfigSurface(scenario),
  }
}

import {
  actionOutcomeFails,
  scenarioOutcomeFails,
} from './c2ActionOutcome.mjs'
import { scenarioHasConfigSurface } from './c2ConfigSurface.mjs'

export { scenarioHasConfigSurface }

const MUTATING_OPERATION_RE = /^(?:add|create|insert|copy|duplicate|move|relocate|delete|remove|edit|rename|format|configure|change|update|set|save|enable|disable|toggle|apply)\b/i
const ACTOR_PREFIX = '(?:(?:the\\s+)?(?:author|user|tester)\\s+)?'
const ACTOR_CONTEXT_RE = /^(?:the\s+)?(?:author|user|tester)\s+/i
const MUTATING_ACTION_RE = new RegExp(`^${ACTOR_PREFIX}(?:add(?:s|ed|ing)?|creat(?:e|es|ed|ing)|insert(?:s|ed|ing)?|cop(?:y|ies|ied|ying)|duplicat(?:e|es|ed|ing)|delet(?:e|es|ed|ing)|remov(?:e|es|ed|ing)|edit(?:s|ed|ing)?|renam(?:e|es|ed|ing)|format(?:s|ted|ting)?|configur(?:e|es|ed|ing)|chang(?:e|es|ed|ing)|updat(?:e|es|ed|ing)|set(?:s|ting)?|sav(?:e|es|ed|ing)|enabl(?:e|es|ed|ing)|disabl(?:e|es|ed|ing)|toggl(?:e|es|ed|ing)|appl(?:y|ies|ied|ying)|drag(?:s|ged|ging)?)\\b`, 'i')
const OBJECT_NOUN = '(?:widget|object|selector|visual(?:ization)?|filter|control|prompt|grid|text|image|group|panel|chapter|document|dashboard|report|card|container)'
const MOVED_OBJECT_ACTION_RE = new RegExp(`\\b(?:mov(?:e|es|ed|ing)|relocat(?:e|es|ed|ing)|drag(?:s|ged|ging)?)\\s+(?:the\\s+|a\\s+|an\\s+|this\\s+|that\\s+|selected\\s+)?${OBJECT_NOUN}\\b`, 'i')
const RELOCATED_OBJECT_ACTION_RE = new RegExp(`\\b(?:mov(?:e|es|ed|ing)|relocat(?:e|es|ed|ing)|drag(?:s|ged|ging)?|delet(?:e|es|ed|ing)|remov(?:e|es|ed|ing))\\s+(?:the\\s+|a\\s+|an\\s+|this\\s+|that\\s+|selected\\s+)?${OBJECT_NOUN}\\b`, 'i')
const MUTATING_COMMAND_RE = /\b(?:choose|select|click|invoke|trigger)\b[^.;\n]{0,80}\b(?:copy|duplicate|move|relocate|delete|remove|rename|save)\b|\b(?:kebab|menu)\b[^.;\n]{0,80}[▸>]\s*(?:copy|duplicate|move|relocate|delete|remove|rename|save)\b/i
const AUTHORING_RE = /\b(?:authoring|edit mode|design mode|dashboard editor|document editor|report editor)\b/i
const RELOCATION_OR_DELETION_RE = /\b(?:mov(?:e|es|ed|ing)|relocat(?:e|es|ed|ing)|drag(?:s|ged|ging)?|delet(?:e|es|ed|ing)|remov(?:e|es|ed|ing))\b/i
const RELOCATABLE_OBJECT_RE = /\b(?:widget|object|selector|visual(?:ization)?|filter|control|prompt|grid|text|image|group|panel|chapter|document|dashboard|report|card|container)\b/i
const SOURCE_CONTAINER_RE = /\b(?:source|original)\s+(?:container|location|panel|chapter|page|folder|group|section|dashboard|report|document)\b|\b(?:out of|from)\s+(?:the\s+)?(?:source|original)\b|\b(?:out of|from)\s+(?:the\s+)?(?:container|panel|chapter|page|folder|group|section|dashboard|report|document)\b/i
const ASSERTION_RE = /^(?:verify|confirm|check|assert|ensure|observe)\b/i
const UNSUCCESSFUL_ACTION_RE = /^(?:attempt|try|tries|do not|does not|don't|never)\b|^(?:without|avoid(?:s|ed|ing)?|instead of)\s+(?:(?:the|a|an)\s+)?(?:mov|relocat|drag|delet|remov|cop)|\b(?:but|because)\b[^.;\n]{0,60}\b(?:absent|unavailable|disabled|fails?|cannot|can't)\b/i
const NEGATIVE_AFFORDANCE_RE = /\b(?:inspect|verify|confirm|check|assert|ensure|observe)\b[^.;\n]{0,100}\b(?:absence\s+of|absent|unavailable|disabled)\b/i
const NEGATIVE_LABEL_STATE_RE = /^(?:copy(?:\s+group)?|duplicate|move|relocate|delete|remove|rename|save)\b[^.;\n]{0,60}\b(?:(?:is|remains?|should be)\s+)?(?:absent|unavailable|disabled)\b/i
const POSITIVE_LABEL_STATE_RE = /^(?:copy|duplicate|move|relocate|delete|remove|rename|save)\s+(?:button|command|option|entry|item|label|action|control|menu item|group)\s+(?:(?:is|remains?|should be)\s+(?:available|enabled|visible)|appears?|exists?)\b/i
const SURFACE_COMPARISON_RE = /\b(?:trigger|open|invoke)\b[^.;\n]{0,100}\b(?:picker|dialog)\b[^.;\n]{0,140}\b(?:compare|inspect)\b/i
const ACTION_CONTEXT_RE = /^in\s+(?:authoring|edit|design)\s+mode,\s*/i
const PROPERTY_REMOVAL_RE = /\bremov(?:e|es|ed|ing)\s+(?:the\s+)?(?:widget|object|selector|visual(?:ization)?|filter|control|grid|group|dashboard|report)(?:['’]s)?\s+(?:formatting|style|property|configuration|setting|data)\b/i

const textOf = (value) => typeof value === 'string' ? value : ''
const withoutMarkdown = (text) => text.replace(/[*_`]+/g, '')
const itemsOf = (scenario) => [
  ...(Array.isArray(scenario.steps) ? scenario.steps : []),
  ...(Array.isArray(scenario.setup_steps) ? scenario.setup_steps : []),
  ...(Array.isArray(scenario.checks) ? scenario.checks : []),
]
const itemSectionsOf = (scenario) => [scenario.steps, scenario.setup_steps, scenario.checks]
  .filter(Array.isArray)
const itemTexts = (item) => [
  textOf(item?.action ?? item), textOf(item?.expected_result),
  textOf(item?.expected), textOf(item?.description), textOf(item?.text),
].map((text) => text.trim()).filter(Boolean)

const successfulItemsFrom = (items, scenario) => items
  .filter((_, index) => !actionOutcomeFails(items, index, scenario))
const successfulSections = (scenario) => itemSectionsOf(scenario)
  .map((items) => successfulItemsFrom(items, scenario))
const successfulItems = (scenario) => successfulSections(scenario).flat()

const actionTexts = (scenario) => successfulItems(scenario)
  .map((item) => textOf(item?.action ?? item).trim()).filter(Boolean)

const stepText = (steps) => (Array.isArray(steps) ? steps : [])
  .flatMap((step) => [textOf(step?.action), textOf(step?.expected_result), textOf(step?.expected), textOf(step?.description)])
  .join(' ')

const clausesOf = (value) => textOf(value)
  .split(/(?:[.;]|\bthen\b|\n)+/i)
  .map((clause) => clause.trim())
  .filter(Boolean)

const actionGroupSections = (scenario) => {
  const items = itemsOf(scenario)
  if (items.length === 0) return [[clausesOf(scenario.operation)]]
  return successfulSections(scenario).map((section) => section
    .map((item) => itemTexts(item).flatMap(clausesOf))
    .filter((group) => group.length > 0))
}

function actionMutates(action) {
  const plainAction = withoutMarkdown(action)
    .replace(ACTION_CONTEXT_RE, '').replace(ACTOR_CONTEXT_RE, '')
  if (ASSERTION_RE.test(plainAction)
    || UNSUCCESSFUL_ACTION_RE.test(plainAction)
    || NEGATIVE_AFFORDANCE_RE.test(plainAction)
    || NEGATIVE_LABEL_STATE_RE.test(plainAction)
    || POSITIVE_LABEL_STATE_RE.test(plainAction)
    || SURFACE_COMPARISON_RE.test(plainAction)) return false
  return MUTATING_ACTION_RE.test(plainAction)
    || MOVED_OBJECT_ACTION_RE.test(plainAction)
    || MUTATING_COMMAND_RE.test(plainAction)
}

const actionRelocates = (action) => {
  const plainAction = withoutMarkdown(action).replace(ACTION_CONTEXT_RE, '')
  return !PROPERTY_REMOVAL_RE.test(plainAction) && actionMutates(plainAction) && (
    RELOCATED_OBJECT_ACTION_RE.test(plainAction) || (
      MUTATING_COMMAND_RE.test(plainAction) && RELOCATION_OR_DELETION_RE.test(plainAction)
    )
  )
}
const hasSourceRelocation = (clauses) => clauses.some((clause) => (
  actionRelocates(clause)
  && RELOCATION_OR_DELETION_RE.test(clause)
  && RELOCATABLE_OBJECT_RE.test(clause)
  && SOURCE_CONTAINER_RE.test(clause)
))

const hasRelocationAction = (clauses) => clauses.some((clause) => (
  actionRelocates(clause)
  && RELOCATION_OR_DELETION_RE.test(clause)
  && RELOCATABLE_OBJECT_RE.test(clause)
))

const hasSourceResidual = (clauses) => clauses.some((clause) => (
  RELOCATION_OR_DELETION_RE.test(clause) && SOURCE_CONTAINER_RE.test(clause)
))

function hasAdjacentSourceResidual(groups, index) {
  return hasRelocationAction(groups[index])
    && (hasSourceResidual(groups[index]) || hasSourceResidual(groups[index + 1] ?? []))
}

function scenarioText(scenario = {}) {
  return [
    scenario.id, scenario.title, scenario.operation, scenario.mode, scenario.surface,
    scenario.layout, scenario.expected, scenario.notes,
    stepText(scenario.steps), stepText(scenario.setup_steps), stepText(scenario.checks),
  ].map(textOf).filter(Boolean).join(' ')
}

export function scenarioMutates(scenario = {}) {
  const operation = textOf(scenario.operation).trim()
  const items = itemsOf(scenario)
  const actions = actionTexts(scenario)
  return items.length > 0
    ? actions.some(actionMutates)
    : !scenarioOutcomeFails(scenario) && MUTATING_OPERATION_RE.test(operation)
}

export function scenarioIsAuthoring(scenario = {}) {
  const mode = textOf(scenario.mode).trim().toLowerCase()
  return mode ? mode === 'authoring' : AUTHORING_RE.test(scenarioText(scenario))
}

export function scenarioRelocatesOrDeletesFromSource(scenario = {}) {
  if (itemsOf(scenario).length === 0 && scenarioOutcomeFails(scenario)) return false
  const sections = actionGroupSections(scenario)
  return sections.flat().some(hasSourceRelocation)
    || sections.some((groups) => groups.some((_, index) => hasAdjacentSourceResidual(groups, index)))
}

export function hydrateC2CheckSemantics(scenario = {}, coverageManifest) {
  if (!Array.isArray(scenario.checks) || !Array.isArray(coverageManifest?.checks)) return scenario
  const manifestChecks = new Map(coverageManifest.checks.map((check) => [check.check_id, check]))
  return {
    ...scenario,
    checks: scenario.checks.map((check) => ({
      ...(manifestChecks.get(check.check_id) ?? {}),
      ...check,
    })),
  }
}

export function selectC2Probes(scenario, enabled) {
  if (!enabled) return { undoRedo: false, residualSweep: false, configDialog: false }
  return {
    undoRedo: scenarioMutates(scenario) && scenarioIsAuthoring(scenario),
    residualSweep: scenarioRelocatesOrDeletesFromSource(scenario),
    configDialog: scenarioHasConfigSurface(scenario),
  }
}

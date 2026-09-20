import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'
import { executionScenariosFromPlan } from '../execution/executionPlanProjection.mjs'
import { parseDraftScenarioEntries } from '../promptDrafting/draftScenarioEntries.mjs'

const TITLE_RE = /^\s*[-*]\s+/
const HEADING_RE = /^#{1,6}\s+/
const OUT_OF_SCOPE_RE = /\bout of scope\b|\bassumptions\b/i
const DISPOSITION_RE = /\bout of scope\b|\bnot-this-feature\b|\bunsupported-execution-unit\b|\bdeferred\b|\bnot an executable scenario\b/i
const METADATA_RE = /^(?:Applies to|Iterates|Risk refs|Fixture isolation|Requires fixture capabilities|Provides fixture capabilities|Fixture):/i

const normalizedTitle = (value) => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
const indentOf = (line) => String(line ?? '').match(/^\s*/)?.[0].length ?? 0
const boundedBlock = (block) => String(block ?? '').split('\n').filter((line, index, lines) => (
  !lines.slice(0, index).some((prior) => HEADING_RE.test(prior))
)).join('\n')

function nonMetadataLeaves(entry) {
  return boundedBlock(entry.block).split('\n').slice(1).flatMap((line) => {
    if (!TITLE_RE.test(line)) return []
    const text = line.replace(TITLE_RE, '').trim()
    if (!text || METADATA_RE.test(text) || /^<!--/.test(text) || text.startsWith('|')) return []
    return [text]
  })
}

export function isDispositionOnlyScenario(entry) {
  if (!OUT_OF_SCOPE_RE.test(entry.topLayer)) return false
  const leaves = nonMetadataLeaves(entry)
  return leaves.length > 0 && leaves.every((leaf) => DISPOSITION_RE.test(leaf))
}

export function executableDraftEntries(planText) {
  return parseDraftScenarioEntries(planText).filter((entry) => !isDispositionOnlyScenario(entry))
}

const entryKey = (entry) => [entry.topLayer, entry.subcategory, entry.title].map(normalizedTitle).join(' > ')
const scenarioKey = (scenario) => [scenario.category, scenario.subcategory, scenario.title].map(normalizedTitle).join(' > ')

function countKeys(values, keyFn) {
  return values.reduce((counts, value) => {
    const key = keyFn(value)
    return { ...counts, [key]: (counts[key] ?? 0) + 1 }
  }, {})
}

function hierarchyFailures(entries) {
  return entries.flatMap((entry, index) => {
    const firstLine = boundedBlock(entry.block).split('\n')[0] ?? ''
    if (indentOf(firstLine) === 8 && entry.ancestors.length === 2) return []
    return [`SCENARIO_HIERARCHY scenario "${entry.title}" ordinal ${index + 1}: expected category/subcategory/scenario indentation 0/4/8`]
  })
}

function parityFailures(entries, projected) {
  const authored = countKeys(entries, entryKey)
  const consumed = countKeys(projected, scenarioKey)
  const keys = [...new Set([...Object.keys(authored), ...Object.keys(consumed)])]
  return keys.flatMap((key) => authored[key] === consumed[key]
    ? []
    : [`SCENARIO_CONSUMER_MISMATCH ${key}: authored ${authored[key] ?? 0}, execution consumer ${consumed[key] ?? 0}`])
}

function missingProjectionFailures(entries, projected) {
  const projectedKeys = new Set(projected.map(scenarioKey))
  return entries.flatMap((entry, index) => {
    const canonical = indentOf(boundedBlock(entry.block).split('\n')[0] ?? '') === 8
      && entry.ancestors.length === 2
    if (!canonical || projectedKeys.has(entryKey(entry))) return []
    return [`MISSING_ACTION_ORACLE scenario "${entry.title}" ordinal ${index + 1}: execution consumer observed no paired action and expected result`]
  })
}

function stepFailures(scenarios) {
  return scenarios.flatMap((scenario, index) => {
    const missing = scenario.steps.find((step) => !step.action.trim() || !step.expected.trim())
    return missing
      ? [`MISSING_ACTION_ORACLE scenario "${scenario.title}" ordinal ${index + 1}: every executable action requires its own immediate observable expected result`]
      : []
  })
}

export function validateScenarioConsumerParity(planText) {
  const allEntries = parseDraftScenarioEntries(planText)
  const entries = executableDraftEntries(planText)
  const projected = executionScenariosFromPlan(planText)
  const hiddenOutOfScope = allEntries.filter((entry) => OUT_OF_SCOPE_RE.test(entry.topLayer) && !isDispositionOnlyScenario(entry))
  const failures = [
    ...hierarchyFailures(allEntries),
    ...hiddenOutOfScope.map((entry, index) => `SCENARIO_CONSUMER_MISMATCH ${entryKey(entry)} ordinal ${index + 1}: executable content is hidden under Out of Scope / Assumptions`),
    ...missingProjectionFailures(entries, projected),
    ...parityFailures(entries, projected),
    ...stepFailures(parseQaPlan(String(planText)).scenarios.filter((scenario) => projected.some((item) => item.id === scenario.id))),
  ]
  return { ok: failures.length === 0, failures, warnings: [] }
}

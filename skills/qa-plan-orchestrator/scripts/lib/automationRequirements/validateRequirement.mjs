import { PLATFORM_ROUTES } from '../execution/platformRoutes.mjs'
import { declaredRoute, resolvedRoute } from './disposition.mjs'
import { isLibrarySurface, registeredModes } from './registry.mjs'
import {
  DISPOSITION_KEYS, DISPOSITION_KINDS, ITERATE_KEYS, REQUIREMENT_ID_RE, REQUIREMENT_KEYS,
  SOURCE_KEYS, STEP_KEYS, TARGET_KEYS, exactKeyFailures,
} from './schema.mjs'

const trimmed = (value) => String(value ?? '').trim()
const paired = (step) => trimmed(step?.action) !== '' && trimmed(step?.expected) !== ''
const LIBRARY_MODES = Object.freeze(['authoring', 'consumption'])

function arrayFailures(value, label, fail) {
  if (!Array.isArray(value)) fail(`${label} must be an array`)
  return Array.isArray(value)
}

function sourceFailures(source, label, fail) {
  exactKeyFailures(source, SOURCE_KEYS, `${label}.source`).forEach(fail)
  if (trimmed(source?.scenario_id) === '') fail(`${label}.source.scenario_id is empty`)
  if (trimmed(source?.title) === '') fail(`${label}.source.title is empty`)
  if (!Array.isArray(source?.references) || source.references.every((item) => trimmed(item) === '')) {
    fail(`${label}.source.references must name at least one non-empty reference`)
  }
}

function targetFailures(target, label, registry, fail) {
  exactKeyFailures(target, TARGET_KEYS, label).forEach(fail)
  const surface = trimmed(target?.surface)
  const mode = trimmed(target?.mode)
  if (!isLibrarySurface(surface)) return
  const modes = registeredModes(registry, surface)
  if (!modes) fail(`${label} surface "${surface}" is not a registered surface`)
  if (!LIBRARY_MODES.includes(mode)) {
    fail(`${label} mode must be exactly authoring or consumption`)
    return
  }
  if (modes && !modes.includes(mode)) fail(`${label} mode "${mode}" is not registered for "${surface}"`)
}

function stepFailures(step, label, fail) {
  exactKeyFailures(step, STEP_KEYS, label).forEach(fail)
  if (trimmed(step?.action) === '') fail(`${label} action is empty`)
  if (trimmed(step?.expected) === '') fail(`${label} expected is empty`)
  if (!Array.isArray(step?.claim_keys) || step.claim_keys.length > 1) {
    fail(`${label} claim_keys must be an array of zero or one claim_key`)
  }
}

function dispositionFailures(disposition, label, fail) {
  exactKeyFailures(disposition, DISPOSITION_KEYS, `${label}.disposition`).forEach(fail)
  if (!DISPOSITION_KINDS.includes(disposition?.kind)) {
    fail(`${label}.disposition.kind is not one of ${DISPOSITION_KINDS.join('/')}`)
  }
  const evidence = disposition?.evidence
  if (!Array.isArray(evidence) || evidence.every((item) => trimmed(item) === '')) {
    fail(`${label}.disposition.evidence must include a non-empty string`)
  }
}

function isBrowserLibraryCandidate(row, platformRoutes) {
  const targets = Array.isArray(row?.targets) ? row.targets : []
  if (!targets.some((target) => isLibrarySurface(target?.surface))) return false
  const route = resolvedRoute({ route: row?.route, rawText: '' }, targets, platformRoutes)
    || declaredRoute({ route: row?.route, rawText: '' })
  return route === '' || route === 'browser'
}

export function requirementFailures(row, index, { registry, platformRoutes = PLATFORM_ROUTES } = {}) {
  const failures = []
  const fail = (message) => failures.push(message)
  const label = `requirements[${index}]`
  exactKeyFailures(row, REQUIREMENT_KEYS, label).forEach(fail)
  if (!REQUIREMENT_ID_RE.test(trimmed(row?.id))) fail(`${label} id is not a canonical req_<8-hex> semantic id`)
  sourceFailures(row?.source, label, fail)
  if (arrayFailures(row?.targets, `${label}.targets`, fail)) {
    row.targets.forEach((target, i) => targetFailures(target, `${label}.targets[${i}]`, registry, fail))
  }
  if (arrayFailures(row?.iterates, `${label}.iterates`, fail)) {
    row.iterates.forEach((entry, i) => exactKeyFailures(entry, ITERATE_KEYS, `${label}.iterates[${i}]`).forEach(fail))
  }
  if (arrayFailures(row?.fixture_refs, `${label}.fixture_refs`, fail)) {
    row.fixture_refs.forEach((item, i) => {
      if (trimmed(item) === '') fail(`${label}.fixture_refs[${i}] is empty`)
    })
  }
  const stepsOk = arrayFailures(row?.steps, `${label}.steps`, fail)
  if (stepsOk) row.steps.forEach((step, i) => stepFailures(step, `${label}.steps[${i}]`, fail))
  dispositionFailures(row?.disposition, label, fail)
  const pairedSteps = stepsOk ? row.steps.filter(paired) : []
  if (pairedSteps.length === 0 && (row?.disposition?.kind === 'e2e_candidate' || isBrowserLibraryCandidate(row, platformRoutes))) {
    fail(`${label} has zero paired action/expected steps`)
  }
  return failures
}

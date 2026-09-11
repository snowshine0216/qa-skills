import { absenceContext, keepOnlyContextsMatch } from './provenAbsenceContext.mjs'

export const PAUSE_ABSENCE_KEY = 'library.pause-consumption-controls'
export const KEEP_ONLY_ABSENCE_KEY = 'library.keep-only-exclude'

const PAUSE_WIDGET = /\bpause\b|\bresume\b|single-icon-library-(?:pause|resume)/i
const LAST_UPDATED_TOGGLE = /\blast\s+updated\b.*\b(?:hide|show|hidden|visible)\b|\b(?:hide|show)\b.*\blast\s+updated\b/i
const EDITOR_ROUTE = /https?:\/\/[^\s"']*\/edit(?:\/|\b)|(?:^|[\s"'])\/[^\s"']*edit(?:\/|\b)/i
const KEEP_ONLY_WIDGET = /\bkeep[\s-]+only\b|\bkeep only\/exclude\b/i
const EXCLUDE_CONTROL = /\bexclude\b/i
const FILTER_DATA = /\bfilter\s+data\b|\bview\s+filter\b|\bnavbar-report-filter\b/i
const SETUP_ONLY = /^\s*(?:open|login|log\s+in|navigate|take\s+(?:a\s+)?screenshot|capture\s+(?:a\s+)?screenshot)\b/i
const PRODUCT_ACTION = /\b(?:export|download|delete|remove|save|create|edit|format|filter|sort|copy|move|duplicate|send|subscribe|schedule|refresh)\b/i
const BODY_FIELDS = ['title', 'operation', 'steps', 'setup_steps', 'checks']
const COLLECTION_FIELDS = ['steps', 'setup_steps', 'checks']

function textOf(value) {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(textOf).join(' ')
  if (!value || typeof value !== 'object') return ''
  return Object.values(value).map(textOf).join(' ')
}

function dispatchedBody(scenario) {
  return BODY_FIELDS.map((field) => textOf(scenario?.[field])).join(' ')
}

export function isConsumptionPauseScenario(scenario) {
  const body = dispatchedBody(scenario)
  return PAUSE_WIDGET.test(body) && !EDITOR_ROUTE.test(body)
}

function absenceProof(scenario, result, key, eligible) {
  if (result?.status !== 'fail' || !eligible(scenario)) return null
  const error = result?.errors?.find((entry) => entry?.code === 'UI_CONTROL_ABSENT')
  if (!error) return null
  const proof = {
    key,
    error_code: 'UI_CONTROL_ABSENT',
    proving_unit: scenario.id,
    evidence: {
      result_path: `scenarios/${scenario.id}/result.json`,
      screenshot: error.screenshot ?? null,
    },
  }
  return key === KEEP_ONLY_ABSENCE_KEY ? { ...proof, context: absenceContext(scenario) } : proof
}

export function provenPauseAbsenceProof(scenario, result) {
  return absenceProof(scenario, result, PAUSE_ABSENCE_KEY, isConsumptionPauseScenario)
}

export function provenKeepOnlyAbsenceProof(scenario, result) {
  return absenceProof(scenario, result, KEEP_ONLY_ABSENCE_KEY, hasKeepOnlyWork)
}

export function provenAbsenceProof(scenario, result) {
  return provenPauseAbsenceProof(scenario, result) ?? provenKeepOnlyAbsenceProof(scenario, result)
}

function proofByKey(registry, key, matches) {
  return registry?.absences?.find((entry) => (
    entry?.key === key && entry?.error_code === 'UI_CONTROL_ABSENT' && matches(entry)
  )) ?? null
}

function isPauseFamily(value, hasPauseWidget) {
  const text = textOf(value)
  return PAUSE_WIDGET.test(text) || (hasPauseWidget && LAST_UPDATED_TOGGLE.test(text))
}

function isKeepOnlyFamily(value) {
  const text = textOf(value)
  if (FILTER_DATA.test(text)) return false
  return KEEP_ONLY_WIDGET.test(text) || EXCLUDE_CONTROL.test(text)
}

function hasKeepOnlyWork(scenario) {
  return COLLECTION_FIELDS.some((field) => (
    Array.isArray(scenario?.[field]) && scenario[field].some(isKeepOnlyFamily)
  )) || KEEP_ONLY_WIDGET.test(textOf(scenario?.title)) || KEEP_ONLY_WIDGET.test(textOf(scenario?.operation))
}

function projectCollections(scenario, isFamily) {
  return COLLECTION_FIELDS.reduce((projection, field) => {
    if (!Array.isArray(scenario?.[field])) return projection
    const entries = scenario[field].map((entry, index) => ({
      entry, dropped: isFamily(entry), index,
    }))
    return {
      scenario: {
        ...projection.scenario,
        [field]: entries.filter(({ dropped }) => !dropped).map(({ entry }) => entry),
      },
      droppedChecks: [
        ...projection.droppedChecks,
        ...entries.filter(({ dropped }) => dropped)
          .map(({ entry, index }) => ({ field, index, ...entry })),
      ],
    }
  }, { scenario: { ...scenario }, droppedChecks: [] })
}

function classifyFamily(scenario, citation, isFamily) {
  const projected = projectCollections(scenario, isFamily)
  if (projected.droppedChecks.length === 0) {
    return { kind: 'unchanged', scenario, droppedChecks: [], citation: null }
  }
  const kind = remainingProductWork(projected.scenario).length === 0 ? 'skip' : 'mixed'
  return { kind, ...projected, citation }
}

function remainingProductWork(scenario) {
  return COLLECTION_FIELDS
    .flatMap((field) => Array.isArray(scenario?.[field]) ? scenario[field] : [])
    .filter((entry) => {
      const text = textOf(entry)
      return !SETUP_ONLY.test(text) || PRODUCT_ACTION.test(text)
    })
}

export function classifyProvenAbsence(scenario, registry) {
  const pause = proofByKey(registry, PAUSE_ABSENCE_KEY, () => true)
  if (pause && isConsumptionPauseScenario(scenario)) {
    const projected = projectCollections(scenario, (entry) => isPauseFamily(entry, true))
    const kind = remainingProductWork(projected.scenario).length === 0 ? 'skip' : 'mixed'
    return { kind, ...projected, citation: pause }
  }

  const keepOnly = proofByKey(registry, KEEP_ONLY_ABSENCE_KEY, (entry) => (
    keepOnlyContextsMatch(entry.context, absenceContext(scenario))
  ))
  if (keepOnly) return classifyFamily(scenario, keepOnly, isKeepOnlyFamily)

  return { kind: 'unchanged', scenario, droppedChecks: [], citation: null }
}

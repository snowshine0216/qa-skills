export const PAUSE_ABSENCE_KEY = 'library.pause-consumption-controls'

const PAUSE_WIDGET = /\bpause\b|\bresume\b|single-icon-library-(?:pause|resume)/i
const LAST_UPDATED_TOGGLE = /\blast\s+updated\b.*\b(?:hide|show|hidden|visible)\b|\b(?:hide|show)\b.*\blast\s+updated\b/i
const EDITOR_ROUTE = /https?:\/\/[^\s"']*\/edit(?:\/|\b)|(?:^|[\s"'])\/[^\s"']*edit(?:\/|\b)/i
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

export function provenPauseAbsenceProof(scenario, result) {
  if (result?.status !== 'fail' || !isConsumptionPauseScenario(scenario)) return null
  const error = result?.errors?.find((entry) => entry?.code === 'UI_CONTROL_ABSENT')
  if (!error) return null
  return {
    key: PAUSE_ABSENCE_KEY,
    error_code: 'UI_CONTROL_ABSENT',
    proving_unit: scenario.id,
    evidence: {
      result_path: `scenarios/${scenario.id}/result.json`,
      screenshot: error.screenshot ?? null,
    },
  }
}

function pauseProof(registry) {
  return registry?.absences?.find((entry) => (
    entry?.key === PAUSE_ABSENCE_KEY && entry?.error_code === 'UI_CONTROL_ABSENT'
  )) ?? null
}

function isPauseFamily(value, hasPauseWidget) {
  const text = textOf(value)
  return PAUSE_WIDGET.test(text) || (hasPauseWidget && LAST_UPDATED_TOGGLE.test(text))
}

function projectCollections(scenario, hasPauseWidget) {
  return COLLECTION_FIELDS.reduce((projection, field) => {
    if (!Array.isArray(scenario?.[field])) return projection
    const entries = scenario[field].map((entry, index) => ({
      entry, dropped: isPauseFamily(entry, hasPauseWidget), index,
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

function remainingProductWork(scenario) {
  return COLLECTION_FIELDS
    .flatMap((field) => Array.isArray(scenario?.[field]) ? scenario[field] : [])
    .filter((entry) => {
      const text = textOf(entry)
      return !SETUP_ONLY.test(text) || PRODUCT_ACTION.test(text)
    })
}

export function classifyProvenAbsence(scenario, registry) {
  const citation = pauseProof(registry)
  if (!citation) return { kind: 'unchanged', scenario, droppedChecks: [], citation: null }

  if (!isConsumptionPauseScenario(scenario)) {
    return { kind: 'unchanged', scenario, droppedChecks: [], citation: null }
  }

  const projected = projectCollections(scenario, true)
  const kind = remainingProductWork(projected.scenario).length === 0 ? 'skip' : 'mixed'
  return { kind, ...projected, citation }
}

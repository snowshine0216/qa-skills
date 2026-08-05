import { openModal } from './viewState.js'
import { clearOperationError, setOperationError } from './operationState.js'

const errorMessage = error => error instanceof Error ? error.message : String(error)
const replaceTopModal = (state, modal) => ({ ...state, modalStack: [...state.modalStack.slice(0, -1), modal] })

const DATASETS = Object.freeze({ phase0: 'knowledge/inventory/artifacts.json', phase45: 'knowledge/cross-functional/' })
const neutralDefinition = suite => ({
  case_id: '', query: '', evidence_fixture: '', required_behavior: '', required_negatives: '', primary_assertion: '',
  as_of: '', source_snapshot_id: '', knowledge_snapshot_id: '', limit: 0,
  positives: [], negatives: [], gates: { recall: 1, precision: 1, ndcg: 1 }, fixtures: [], expected_empty: false,
  ...(suite === 'phase0'
    ? { required_facets: {}, assert_selected_facets: {}, excluded_keys: [] }
    : { min_overlap: 1, expected_projection_errors: 0 }),
})

const draftFrom = (item, suite = item?.suite ?? 'phase0') => {
  const definition = item?.definition ?? neutralDefinition(suite)
  return {
    case_id: item?.case_id ?? '', suite, query: item?.query ?? '', dataset: DATASETS[suite],
    expected_result: item?.expected_result ?? '', required_positives: (item?.required_positives ?? []).join(', '),
    hard_negatives: (item?.hard_negatives ?? []).join(', '), gates: JSON.stringify(item?.gates ?? definition.gates, null, 2),
    advanced: JSON.stringify(definition, null, 2), definition,
  ...(item ? {
    base_case_id: item.case_id, base_case_digest: item.definition_digest,
  } : {}),
  }
}

const parseObject = value => { try { const result = JSON.parse(value); return result && typeof result === 'object' && !Array.isArray(result) ? result : null } catch { return null } }
const nonEmpty = value => typeof value === 'string' && value.trim().length > 0
const completeFixture = value => value && ['artifact_id', 'label', 'search_text'].every(key => nonEmpty(value[key]))
const missingRequiredField = (draft, advanced) => [
  'case_id', 'query', 'expected_result', 'hard_negatives',
  ...(advanced?.expected_empty === true ? [] : ['required_positives']),
].find(key => !nonEmpty(draft[key]))
const draftCanSave = draft => {
  const gates = parseObject(draft.gates)
  const advanced = parseObject(draft.advanced)
  if (!gates || !advanced || missingRequiredField(draft, advanced)) return false
  if (!['recall', 'precision', 'ndcg'].every(key => Number.isFinite(gates[key]))) return false
  if (!['evidence_fixture', 'required_negatives', 'primary_assertion', 'as_of', 'source_snapshot_id', 'knowledge_snapshot_id'].every(key => nonEmpty(advanced[key]))) return false
  return Number.isInteger(advanced.limit) && advanced.limit > 0
    && Array.isArray(advanced.fixtures) && advanced.fixtures.length > 0 && advanced.fixtures.every(completeFixture)
}

const splitList = value => value.split(',').map(item => item.trim()).filter(Boolean)
const completeDefinition = (draft, gates, advanced) => ({
  ...advanced,
  case_id: draft.case_id,
  query: draft.query,
  required_behavior: draft.expected_result,
  positives: splitList(draft.required_positives),
  negatives: splitList(draft.hard_negatives),
  gates,
})
const draftRequest = (modal, gates, advanced) => modal.editing
  ? {
      kind: 'edit', base_case_id: modal.draft.base_case_id,
      expected_base_digest: modal.draft.base_case_digest,
      definition: completeDefinition(modal.draft, gates, advanced), actor: 'local-operator',
    }
  : {
      kind: 'new', target_suite: modal.draft.suite,
      definition: completeDefinition(modal.draft, gates, advanced), actor: 'local-operator',
    }

export const createSupportModalController = ({ api, getState, setState, draw, activateModal, document, window }) => {
  const commit = next => { setState(next); draw() }
  const focus = selector => document.querySelector(selector)?.focus()
  const patch = values => {
    const state = getState()
    commit(replaceTopModal(state, { ...state.modalStack.at(-1), ...values }))
  }
  const activate = (trigger, initialFocus) => activateModal({
    dialog: document.querySelector('[role="dialog"]'), initialFocus, trigger, scrollY: window.scrollY,
  })
  const open = (trigger, modal, initialFocus = '#modal-close', source = '') => {
    const state = source ? clearOperationError(getState(), source) : getState()
    commit(openModal(state, { ...modal, triggerId: trigger.id, scrollY: window.scrollY }))
    activate(trigger, initialFocus)
  }
  const openAsync = async (source, trigger, load, toModal) => {
    const started = clearOperationError(getState(), source)
    if (started !== getState()) commit(started)
    try { open(trigger, toModal(await load()), '#modal-close', source) } catch (error) { commit(setOperationError(getState(), source, error)) }
  }

  const saveEvaluationDraft = async () => {
    const modal = getState().modalStack.at(-1)
    const missingCommon = ['case_id', 'query', 'expected_result', 'hard_negatives'].find(key => !modal.draft[key]?.trim())
    if (missingCommon) { patch({ error: `${missingCommon.replaceAll('_', ' ')} is required.`, errorField: missingCommon }); focus(`#eval-draft-${missingCommon}`); return }
    let gates
    try { gates = JSON.parse(modal.draft.gates) } catch { patch({ error: 'Objective gates must be valid JSON.', errorField: 'gates' }); focus('#eval-draft-gates'); return }
    let advanced
    try {
      advanced = JSON.parse(modal.draft.advanced)
      if (!advanced || typeof advanced !== 'object' || Array.isArray(advanced)) throw new Error()
    } catch { patch({ error: 'Advanced evaluator JSON must be a valid object.', errorField: 'advanced' }); focus('#eval-draft-advanced'); return }
    const missing = missingRequiredField(modal.draft, advanced)
    if (missing) { patch({ error: `${missing.replaceAll('_', ' ')} is required.`, errorField: missing }); focus(`#eval-draft-${missing}`); return }
    if (!draftCanSave(modal.draft)) {
      patch({ error: 'Complete the required evaluator fields, snapshots, cutoff, and fixtures before saving.', errorField: 'advanced' })
      focus('#eval-draft-advanced')
      return
    }
    try {
      const saved = await api.saveEvaluationDraft(draftRequest(modal, gates, advanced))
      patch({ saved, error: '', errorField: '' }); focus('#modal-close')
    } catch (error) { patch({ error: errorMessage(error), errorField: '' }) }
  }

  const submitRetrievalFeedback = async () => {
    const modal = getState().modalStack.at(-1)
    if (!modal.note?.trim()) { patch({ error: 'Feedback is required.' }); focus('#retrieval-feedback-note'); return }
    try {
      const saved = await api.retrievalFeedback({ query: modal.query, result_id: modal.result.artifact_id, result_digest: modal.result.digest, reviewer: 'local-operator', note: modal.note })
      const journey = (await api.journey()).events
      commit(replaceTopModal({ ...getState(), journey }, { ...getState().modalStack.at(-1), saved, error: '' }))
      focus('#modal-close')
    } catch (error) { patch({ error: errorMessage(error) }) }
  }

  return Object.freeze({
    showHelp: trigger => open(trigger, { id: 'help' }),
    showReference: (trigger, id) => openAsync('support:reference', trigger, () => api.reference(id), reference => ({ id: 'reference', reference })),
    showEvaluationCase: (trigger, id) => openAsync('support:evaluation-case', trigger, () => api.evaluationCase(id), dossier => ({ id: 'evaluation-case', dossier })),
    showEvaluationDraft: (trigger, caseId) => {
      const source = getState().evaluationCatalog.cases.find(item => item.case_id === caseId)
      const draft = draftFrom(source)
      open(trigger, { id: 'evaluation-draft', draft, canSave: draftCanSave(draft), editing: Boolean(source), triggerId: trigger.id || 'add-evaluation-case' }, '#eval-draft-case_id')
    },
    saveEvaluationDraft,
    showRetrievalFeedback: (trigger, id) => {
      const state = getState()
      const result = state.retrieval?.results.find(item => item.artifact_id === id)
      if (result) open(trigger, { id: 'retrieval-feedback', result, query: state.retrieval.query, note: '', error: '' }, '#retrieval-feedback-note')
    },
    submitRetrievalFeedback,
    updateEvaluationDraft: (key, value) => {
      const modal = getState().modalStack.at(-1)
      if (key === 'suite' && !modal.editing) {
        const draft = draftFrom(null, value)
        patch({ draft, canSave: false, error: '', errorField: '' })
        return
      }
      const draft = { ...modal.draft, [key]: value }
      patch({ draft, canSave: draftCanSave(draft), error: '', errorField: '' })
    },
    updateRetrievalFeedback: note => patch({ note, error: '' }),
  })
}

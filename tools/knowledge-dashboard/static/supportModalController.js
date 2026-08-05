import { openModal } from './viewState.js'
import { clearOperationError, setOperationError } from './operationState.js'

const errorMessage = error => error instanceof Error ? error.message : String(error)
const replaceTopModal = (state, modal) => ({ ...state, modalStack: [...state.modalStack.slice(0, -1), modal] })

const draftFrom = item => ({
  case_id: item?.case_id ?? '', suite: item?.suite ?? 'phase45', query: item?.query ?? '', dataset: item?.dataset ?? '',
  expected_result: item?.expected_result ?? '', required_positives: (item?.required_positives ?? []).join(', '),
  hard_negatives: (item?.hard_negatives ?? []).join(', '), gates: JSON.stringify(item?.gates ?? { recall: 1 }, null, 2),
  ...(item ? {
    base_case_id: item.case_id, base_case_digest: item.definition_digest,
    definition: item.definition,
  } : {}),
})

const splitList = value => value.split(',').map(item => item.trim()).filter(Boolean)
const completeDefinition = (draft, gates) => ({
  ...(draft.definition ?? {}),
  case_id: draft.case_id,
  query: draft.query,
  required_behavior: draft.expected_result,
  positives: splitList(draft.required_positives),
  negatives: splitList(draft.hard_negatives),
  gates,
})
const draftRequest = (modal, gates) => modal.editing
  ? {
      kind: 'edit', base_case_id: modal.draft.base_case_id,
      expected_base_digest: modal.draft.base_case_digest,
      definition: completeDefinition(modal.draft, gates), actor: 'local-operator',
    }
  : {
      kind: 'new', target_suite: modal.draft.suite,
      definition: completeDefinition(modal.draft, gates), actor: 'local-operator',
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
    const missing = ['case_id', 'query', 'dataset', 'expected_result'].find(key => !modal.draft[key]?.trim())
    if (missing) { patch({ error: `${missing.replaceAll('_', ' ')} is required.`, errorField: missing }); focus(`#eval-draft-${missing}`); return }
    let gates
    try { gates = JSON.parse(modal.draft.gates) } catch { patch({ error: 'Objective gates must be valid JSON.', errorField: 'gates' }); focus('#eval-draft-gates'); return }
    try {
      const saved = await api.saveEvaluationDraft(draftRequest(modal, gates))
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
      open(trigger, { id: 'evaluation-draft', draft: draftFrom(source), editing: Boolean(source), triggerId: trigger.id || 'add-evaluation-case' }, '#eval-draft-case_id')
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
      patch({ draft: { ...modal.draft, [key]: value }, error: '', errorField: '' })
    },
    updateRetrievalFeedback: note => patch({ note, error: '' }),
  })
}

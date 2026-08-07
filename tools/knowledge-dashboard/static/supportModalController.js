import { openModal } from './viewState.js'
import { clearOperationError, setOperationError } from './operationState.js'

const errorMessage = error => error instanceof Error ? error.message : String(error)
const replaceTopModal = (state, modal) => ({ ...state, modalStack: [...state.modalStack.slice(0, -1), modal] })

export const createSupportModalController = ({ api, getState, setState, draw, activateModal, document, window, randomUUID = () => globalThis.crypto.randomUUID() }) => {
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
  const submitRetrievalFeedback = async () => {
    const modal = getState().modalStack.at(-1)
    if (!modal.note?.trim()) { patch({ error: 'Feedback is required.' }); focus('#retrieval-feedback-note'); return }
    try {
      const saved = await api.retrievalFeedback({ request_id: modal.requestId, query: modal.query, limit: modal.limit, rank: modal.rank, result_id: modal.result.artifact_id, result_digest: modal.result.digest, reviewer: 'local-operator', note: modal.note })
      const journey = (await api.journey()).events
      const current = getState()
      const entries = [saved.feedback, ...(current.retrievalFeedback ?? []).filter(entry => entry.event_id !== saved.feedback.event_id)]
      commit(replaceTopModal({ ...current, journey, retrievalFeedback: entries }, { ...current.modalStack.at(-1), saved, error: '' }))
      focus('#modal-close')
    } catch (error) { patch({ error: errorMessage(error) }); focus('#retrieval-feedback-note') }
  }
  return Object.freeze({
    showHelp: trigger => open(trigger, { id: 'help' }),
    showReference: (trigger, id) => openAsync('support:reference', trigger, () => api.reference(id), reference => ({ id: 'reference', reference })),
    showRetrievalFeedback: (trigger, id) => {
      const state = getState()
      const result = state.retrieval?.results.find(item => item.artifact_id === id)
      if (result) open(trigger, { id: 'retrieval-feedback', result, rank: state.retrieval.results.indexOf(result) + 1, limit: state.retrieval.limit, query: state.retrieval.query, requestId: randomUUID(), note: '', error: '' }, '#retrieval-feedback-note')
    },
    submitRetrievalFeedback,
    updateRetrievalFeedback: note => patch({ note, error: '' }),
    toggleRetrievalFeedback: id => {
      const state = getState()
      const expanded = new Set(state.expandedRetrievalFeedback ?? [])
      expanded.has(id) ? expanded.delete(id) : expanded.add(id)
      commit({ ...state, expandedRetrievalFeedback: [...expanded] })
    },
  })
}

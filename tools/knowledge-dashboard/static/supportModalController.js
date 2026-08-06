import { openModal } from './viewState.js'
import { clearOperationError, setOperationError } from './operationState.js'

const errorMessage = error => error instanceof Error ? error.message : String(error)
const replaceTopModal = (state, modal) => ({ ...state, modalStack: [...state.modalStack.slice(0, -1), modal] })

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
    showRetrievalFeedback: (trigger, id) => {
      const state = getState()
      const result = state.retrieval?.results.find(item => item.artifact_id === id)
      if (result) open(trigger, { id: 'retrieval-feedback', result, query: state.retrieval.query, note: '', error: '' }, '#retrieval-feedback-note')
    },
    submitRetrievalFeedback,
    updateRetrievalFeedback: note => patch({ note, error: '' }),
  })
}

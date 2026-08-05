import { openModal } from './viewState.js'
import {
  canSaveEvaluationDraft,
  createEvaluationDraftState,
  createEvaluationSuccessorState,
  evaluationDraftDossier,
  evaluationDraftRequest,
  missingEvaluationRequired,
  parseEvaluationObject,
} from './evaluationDraftState.js'

const errorMessage = error => error instanceof Error ? error.message : String(error)
const replaceTop = (state, modal) => ({ ...state, modalStack: [...state.modalStack.slice(0, -1), modal] })

export const createEvaluationLifecycleController = ({ api, getState, setState, draw, activateModal, document, window, randomUUID, setTimer = setTimeout }) => {
  const commit = next => { setState(next); draw() }
  const patch = values => commit(replaceTop(getState(), { ...getState().modalStack.at(-1), ...values }))
  const stillCurrent = instanceId => getState().modalStack.at(-1)?.instanceId === instanceId
  const focus = (selector, instanceId = getState().modalStack.at(-1)?.instanceId) => window.requestAnimationFrame(() => {
    if (!stillCurrent(instanceId)) return
    const dialog = document.querySelector('[role="dialog"]')
    if (!dialog?.contains(document.activeElement)) document.querySelector(selector)?.focus({ preventScroll: true })
  })
  const catalogs = async () => {
    const [drafts, replays, promotions] = await Promise.all([api.evaluationDrafts(), api.evaluationReplays(), api.evaluationPromotions()])
    return { drafts: drafts.drafts, replays: replays.jobs, promotions: promotions.promotions }
  }
  const lifecycle = async (dossier, values = {}) => ({
    id: 'evaluation-lifecycle', instanceId: randomUUID(), dossier, ...await catalogs(), reviewReason: '', ...values,
  })
  const open = (trigger, modal, initialFocus) => {
    commit(openModal(getState(), { ...modal, triggerId: trigger.id, scrollY: window.scrollY }))
    activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus, trigger, scrollY: window.scrollY })
  }
  const showCase = async (trigger, caseId) => {
    try { open(trigger, await lifecycle(await api.evaluationCase(caseId)), '#modal-close') } catch (error) { commit({ ...getState(), error: errorMessage(error), errorSource: 'evaluation:lifecycle' }) }
  }
  const showSavedDraft = async (trigger, draftId) => {
    try {
      const draft = await api.evaluationDraft(draftId)
      const dossier = draft.base_case_id ? await api.evaluationCase(draft.base_case_id) : evaluationDraftDossier(draft)
      open(trigger, await lifecycle(dossier, { savedDraftId: draftId }), '#modal-close')
    } catch (error) { commit({ ...getState(), error: errorMessage(error), errorSource: 'evaluation:lifecycle' }) }
  }
  const showDraft = (trigger, caseId) => {
    const source = getState().evaluationCatalog.cases.find(item => item.case_id === caseId)
    const draft = createEvaluationDraftState(source)
    const modal = { id: 'evaluation-draft', instanceId: randomUUID(), draft, canSave: canSaveEvaluationDraft(draft), editing: Boolean(source), triggerId: trigger.id || 'add-evaluation-case', scrollY: window.scrollY }
    const top = getState().modalStack.at(-1)
    if (top?.id === 'evaluation-lifecycle') commit(replaceTop(getState(), { ...modal, triggerId: top.triggerId, scrollY: top.scrollY }))
    else open(trigger, modal, '#eval-draft-case_id')
    focus('#eval-draft-case_id')
  }
  const reviseDraft = button => {
    const lifecycleModal = getState().modalStack.at(-1)
    const saved = lifecycleModal.drafts.find(value => value.draft_id === button.dataset.draftId && value.is_latest !== false)
    const promotion = lifecycleModal.promotions.find(value => value.draft_id === saved?.draft_id)
    if (!saved || !['changes-requested', 'rejected'].includes(promotion?.status)) {
      patch({ error: 'This draft revision is stale or unavailable. Refresh the case before revising.' })
      return
    }
    const draft = createEvaluationSuccessorState(saved)
    const modal = {
      id: 'evaluation-draft', instanceId: randomUUID(), draft, canSave: canSaveEvaluationDraft(draft), editing: true, revising: true,
      triggerId: lifecycleModal.triggerId, scrollY: lifecycleModal.scrollY,
    }
    commit(replaceTop(getState(), modal))
    focus('#eval-draft-query', modal.instanceId)
  }
  const invalid = (message, field) => { patch({ error: message, errorField: field }); focus(`#eval-draft-${field}`) }
  const saveDraft = async () => {
    const modal = getState().modalStack.at(-1)
    const advanced = parseEvaluationObject(modal.draft.advanced)
    const gates = parseEvaluationObject(modal.draft.gates)
    if (!advanced) return invalid('Advanced evaluator JSON must be a valid object.', 'advanced')
    if (!gates) return invalid('Objective gates must be valid JSON.', 'gates')
    const missing = missingEvaluationRequired(modal.draft, advanced)
    if (missing) return invalid(`${missing.replaceAll('_', ' ')} is required.`, missing)
    if (!canSaveEvaluationDraft(modal.draft)) return invalid('Complete the required evaluator fields, snapshots, cutoff, and fixtures before saving.', 'advanced')
    patch({ pendingAction: 'save', error: '', errorField: '' })
    try {
      const saved = await api.saveEvaluationDraft(evaluationDraftRequest(modal, gates, advanced))
      if (!stillCurrent(modal.instanceId)) return
      const governed = getState().evaluationCatalog.cases.find(item => item.case_id === saved.base_case_id)
      const dossier = governed ? await api.evaluationCase(governed.case_id) : evaluationDraftDossier(saved)
      if (!stillCurrent(modal.instanceId)) return
      const next = await lifecycle(dossier, { savedDraftId: saved.draft_id })
      if (!stillCurrent(modal.instanceId)) return
      commit(replaceTop(getState(), { ...next, triggerId: modal.triggerId, scrollY: modal.scrollY }))
      focus('#modal-close', next.instanceId)
    } catch (error) { if (stillCurrent(modal.instanceId)) patch({ pendingAction: '', error: errorMessage(error), errorField: '' }) }
  }
  const waitForReplay = async (runId, instanceId) => {
    const job = await api.evaluationReplay(runId)
    if (!stillCurrent(instanceId)) return null
    if (!['queued', 'running'].includes(job.status)) return job
    await new Promise(resolve => setTimer(resolve, 100))
    if (!stillCurrent(instanceId)) return null
    return waitForReplay(runId, instanceId)
  }
  const replay = async button => {
    const modal = getState().modalStack.at(-1)
    const origin = button.dataset.origin
    const body = origin === 'draft'
      ? { request_id: randomUUID(), definition_origin: 'draft', draft_id: button.dataset.draftId }
      : { request_id: randomUUID(), definition_origin: 'governed', case_id: button.dataset.caseId }
    patch({ pendingAction: `replay:${origin}`, error: '' })
    try {
      const started = await api.replayEvaluation(body)
      if (!stillCurrent(modal.instanceId)) return
      const job = await waitForReplay(started.job.run_id, modal.instanceId)
      if (!stillCurrent(modal.instanceId) || !job) return
      const next = await catalogs()
      if (!stillCurrent(modal.instanceId)) return
      patch({ ...next, pendingAction: '', error: job.status === 'failed' ? job.error : '' })
    } catch (error) {
      if (!stillCurrent(modal.instanceId)) return
      patch({ pendingAction: '', error: errorMessage(error) })
      focus(`[data-action="replay-evaluation"][data-origin="${origin}"]`)
    }
  }
  const promote = async button => {
    const modal = getState().modalStack.at(-1)
    patch({ pendingAction: 'promote', error: '' })
    try {
      await api.promoteEvaluationDraft(button.dataset.draftId, { request_id: randomUUID(), actor: 'local-operator' })
      if (!stillCurrent(modal.instanceId)) return
      const next = await catalogs()
      if (!stillCurrent(modal.instanceId)) return
      patch({ ...next, pendingAction: '' })
    } catch (error) { if (stillCurrent(modal.instanceId)) patch({ pendingAction: '', error: errorMessage(error) }) }
  }
  const decide = async button => {
    const modal = getState().modalStack.at(-1)
    const promotion = modal.promotions.find(value => value.promotion_id === button.dataset.promotionId)
    const decision = button.dataset.decision
    if (!promotion || promotion.status !== 'proposed' || promotion.draft_id !== button.dataset.draftId
      || promotion.promotion_digest !== button.dataset.expectedPromotionDigest) {
      patch({ error: 'This promotion review is stale or unavailable. Refresh the case before deciding.' })
      return
    }
    if (decision !== 'approved' && !modal.reviewReason?.trim()) { patch({ reviewError: 'Review reason is required.' }); focus('#evaluation-promotion-reason'); return }
    patch({ pendingAction: `decision:${decision}`, reviewError: '', error: '' })
    try {
      await api.decideEvaluationPromotion(promotion.promotion_id, {
        request_id: randomUUID(), decision, reviewer: 'local-operator', reason: modal.reviewReason ?? '',
        expected_promotion_digest: promotion.promotion_digest,
      })
      if (!stillCurrent(modal.instanceId)) return
      const next = await catalogs()
      if (!stillCurrent(modal.instanceId)) return
      patch({ ...next, pendingAction: '' })
    } catch (error) { if (stillCurrent(modal.instanceId)) patch({ pendingAction: '', error: errorMessage(error) }) }
  }
  const updateDraft = (key, value) => {
    const modal = getState().modalStack.at(-1)
    const draft = key === 'suite' && !modal.editing
      ? createEvaluationDraftState(null, value)
      : { ...modal.draft, [key]: value }
    const next = { ...modal, draft, canSave: canSaveEvaluationDraft(draft), error: '', errorField: '' }
    if (key === 'suite') commit(replaceTop(getState(), next))
    else setState(replaceTop(getState(), next))
    return next.canSave
  }
  return Object.freeze({ showCase, showSavedDraft, showDraft, reviseDraft, saveDraft, replay, promote, decide,
    updateDraft,
    updateReviewReason: value => patch({ reviewReason: value, reviewError: '' }),
  })
}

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
const DEFAULT_REPLAY_POLLING = Object.freeze({ initialDelayMs: 100, maxDelayMs: 1_000, deadlineMs: 30_000 })
const replayTimeout = (runId, deadlineMs) => new Error(
  `Evaluation replay "${runId}" did not finish within ${deadlineMs / 1_000} seconds. It may still be running; refresh the case to inspect its persisted status.`,
)
const wait = (setTimer, delayMs) => new Promise(resolve => setTimer(resolve, delayMs))
const requestForIntent = (current, intent, body, randomUUID) => {
  const key = JSON.stringify(intent)
  return current?.key === key ? current : { key, body: { request_id: randomUUID(), ...body } }
}
const withinDeadline = (
  promise, remainingMs, error, abort, setTimer, clearTimer,
) => new Promise((resolve, reject) => {
  const timer = setTimer(() => { abort(error); reject(error) }, remainingMs)
  promise.then(
    value => { clearTimer(timer); resolve(value) },
    failure => { clearTimer(timer); reject(failure) },
  )
})

export const createEvaluationLifecycleController = ({
  api, getState, setState, draw, activateModal, document, window, randomUUID,
  setTimer = setTimeout, clearTimer = clearTimeout, now = () => Date.now(), replayPolling = {},
  createAbortController = () => new AbortController(),
  copyText = value => globalThis.navigator.clipboard.writeText(value),
}) => {
  let replayRequest = null
  let promotionRequest = null
  let decisionRequest = null
  let lifecycleOpenRequest = null
  const polling = Object.freeze({ ...DEFAULT_REPLAY_POLLING, ...replayPolling })
  const commit = next => { setState(next); draw() }
  const patch = values => commit(replaceTop(getState(), { ...getState().modalStack.at(-1), ...values }))
  const stillCurrent = instanceId => getState().modalStack.at(-1)?.instanceId === instanceId
  const focus = (selector, instanceId = getState().modalStack.at(-1)?.instanceId) => window.requestAnimationFrame(() => {
    if (!stillCurrent(instanceId)) return
    const dialog = document.querySelector('[role="dialog"]')
    if (!dialog?.contains(document.activeElement)) document.querySelector(selector)?.focus({ preventScroll: true })
  })
  const catalogs = async (options = {}) => {
    const [drafts, replays, promotions] = await Promise.all([
      api.evaluationDrafts(options), api.evaluationReplays(options), api.evaluationPromotions(options),
    ])
    if (replays.jobs.some(job => job.request_id === replayRequest?.body.request_id)) replayRequest = null
    return { drafts: drafts.drafts, replays: replays.jobs, promotions: promotions.promotions }
  }
  const lifecycle = async (dossier, values = {}, options = {}) => ({
    id: 'evaluation-lifecycle', instanceId: randomUUID(), dossier, ...await catalogs(options), reviewReason: '', ...values,
  })
  const open = (trigger, modal, initialFocus) => {
    commit(openModal(getState(), { ...modal, triggerId: trigger.id, scrollY: window.scrollY }))
    activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus, trigger, scrollY: window.scrollY })
  }
  const beginLifecycleOpen = () => {
    lifecycleOpenRequest?.abortController.abort()
    const request = {
      abortController: createAbortController(),
      modalStack: getState().modalStack,
      view: getState().view,
    }
    lifecycleOpenRequest = request
    return request
  }
  const invalidateLifecycleOpen = () => {
    lifecycleOpenRequest?.abortController.abort()
    lifecycleOpenRequest = null
  }
  const ownsLifecycleOpen = request => lifecycleOpenRequest === request
    && getState().modalStack === request.modalStack
    && getState().view === request.view
  const openLifecycle = (request, trigger, modal) => {
    if (!ownsLifecycleOpen(request)) return false
    lifecycleOpenRequest = null
    open(trigger, modal, '#modal-close')
    return true
  }
  const failLifecycleOpen = (request, error) => {
    if (!ownsLifecycleOpen(request)) return
    lifecycleOpenRequest = null
    commit({ ...getState(), error: errorMessage(error), errorSource: 'evaluation:lifecycle' })
  }
  const showCase = async (trigger, caseId) => {
    const request = beginLifecycleOpen()
    const options = { signal: request.abortController.signal }
    try {
      const dossier = await api.evaluationCase(caseId, options)
      if (!ownsLifecycleOpen(request)) return
      const modal = await lifecycle(dossier, {}, options)
      if (!ownsLifecycleOpen(request)) return
      openLifecycle(request, trigger, modal)
    } catch (error) { failLifecycleOpen(request, error) }
  }
  const showSavedDraft = async (trigger, draftId) => {
    const request = beginLifecycleOpen()
    const options = { signal: request.abortController.signal }
    try {
      const draft = await api.evaluationDraft(draftId, options)
      if (!ownsLifecycleOpen(request)) return
      const dossier = draft.base_case_id
        ? await api.evaluationCase(draft.base_case_id, options)
        : evaluationDraftDossier(draft)
      if (!ownsLifecycleOpen(request)) return
      const modal = await lifecycle(dossier, { savedDraftId: draftId }, options)
      if (!ownsLifecycleOpen(request)) return
      openLifecycle(request, trigger, modal)
    } catch (error) { failLifecycleOpen(request, error) }
  }
  const showDraft = (trigger, caseId) => {
    invalidateLifecycleOpen()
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
  const waitForReplay = async (
    runId, instanceId, startedAt = now(), delayMs = polling.initialDelayMs,
  ) => {
    const remainingMs = polling.deadlineMs - (now() - startedAt)
    const timeout = replayTimeout(runId, polling.deadlineMs)
    if (remainingMs <= 0) throw timeout
    const abortController = createAbortController()
    const job = await withinDeadline(
      api.evaluationReplay(runId, { signal: abortController.signal }), remainingMs, timeout,
      error => abortController.abort(error), setTimer, clearTimer,
    )
    if (!stillCurrent(instanceId)) return null
    if (!['queued', 'running'].includes(job.status)) return job
    const pauseMs = Math.min(delayMs, polling.deadlineMs - (now() - startedAt))
    if (pauseMs <= 0) throw timeout
    await wait(setTimer, pauseMs)
    if (!stillCurrent(instanceId)) return null
    return waitForReplay(runId, instanceId, startedAt, Math.min(delayMs * 2, polling.maxDelayMs))
  }
  const requestForReplay = (intent, instanceId) => {
    replayRequest = requestForIntent(replayRequest, { instanceId, intent }, intent, randomUUID)
    return replayRequest
  }
  const replay = async button => {
    const modal = getState().modalStack.at(-1)
    const origin = button.dataset.origin
    const intent = origin === 'draft'
      ? { definition_origin: 'draft', draft_id: button.dataset.draftId }
      : { definition_origin: 'governed', case_id: button.dataset.caseId }
    const request = requestForReplay(intent, modal.instanceId)
    patch({ pendingAction: `replay:${origin}`, error: '' })
    try {
      const started = await api.replayEvaluation(request.body)
      if (!stillCurrent(modal.instanceId)) return
      const job = await waitForReplay(started.job.run_id, modal.instanceId)
      if (!stillCurrent(modal.instanceId) || !job) return
      const next = await catalogs()
      if (!stillCurrent(modal.instanceId)) return
      patch({ ...next, pendingAction: '', error: job.status === 'failed' ? job.error : '' })
      if (replayRequest === request) replayRequest = null
    } catch (error) {
      if (!stillCurrent(modal.instanceId)) return
      patch({ pendingAction: '', error: errorMessage(error) })
      focus(`[data-action="replay-evaluation"][data-origin="${origin}"]`)
    }
  }
  const promote = async button => {
    const modal = getState().modalStack.at(-1)
    const actor = 'local-operator'
    const intent = { draft_id: button.dataset.draftId, actor }
    const request = requestForIntent(promotionRequest, intent, { actor }, randomUUID)
    promotionRequest = request
    patch({ pendingAction: 'promote', error: '' })
    try {
      await api.promoteEvaluationDraft(button.dataset.draftId, request.body)
      if (!stillCurrent(modal.instanceId)) return
      const next = await catalogs()
      if (!stillCurrent(modal.instanceId)) return
      patch({ ...next, pendingAction: '' })
      if (promotionRequest === request) promotionRequest = null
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
    const body = {
      decision, reviewer: 'local-operator', reason: modal.reviewReason ?? '',
      expected_promotion_digest: promotion.promotion_digest,
    }
    const intent = { promotion_id: promotion.promotion_id, ...body }
    const request = requestForIntent(decisionRequest, intent, body, randomUUID)
    decisionRequest = request
    patch({ pendingAction: `decision:${decision}`, reviewError: '', error: '' })
    try {
      await api.decideEvaluationPromotion(promotion.promotion_id, request.body)
      if (!stillCurrent(modal.instanceId)) return
      const next = await catalogs()
      if (!stillCurrent(modal.instanceId)) return
      patch({ ...next, pendingAction: '' })
      if (decisionRequest === request) decisionRequest = null
    } catch (error) { if (stillCurrent(modal.instanceId)) patch({ pendingAction: '', error: errorMessage(error) }) }
  }
  const copyApplyCommand = async button => {
    const modal = getState().modalStack.at(-1)
    const promotion = modal.promotions.find(value => value.promotion_id === button.dataset.promotionId)
    if (!promotion?.apply_command || promotion.status !== 'approved') {
      patch({ applyCopyStatus: 'This apply command is stale or unavailable. Refresh the case.' })
      return
    }
    patch({ applyCopyStatus: 'Copying apply command…' })
    try {
      await copyText(promotion.apply_command)
      if (stillCurrent(modal.instanceId)) patch({ applyCopyStatus: 'Apply command copied.' })
    } catch (error) {
      if (stillCurrent(modal.instanceId)) patch({ applyCopyStatus: `Unable to copy apply command: ${errorMessage(error)}` })
    }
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
  return Object.freeze({ showCase, showSavedDraft, invalidateLifecycleOpen, showDraft, reviseDraft, saveDraft, replay, promote, decide, copyApplyCommand,
    updateDraft,
    updateReviewReason: value => patch({ reviewReason: value, reviewError: '' }),
  })
}

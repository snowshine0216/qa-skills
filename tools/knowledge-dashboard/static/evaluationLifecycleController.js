import { openModal } from './viewState.js'

const errorMessage = error => error instanceof Error ? error.message : String(error)
const replaceTop = (state, modal) => ({ ...state, modalStack: [...state.modalStack.slice(0, -1), modal] })
const DATASETS = Object.freeze({ phase0: 'knowledge/inventory/artifacts.json', phase45: 'knowledge/cross-functional/' })

const neutralDefinition = suite => ({
  case_id: '', query: '', evidence_fixture: '', required_behavior: '', required_negatives: '', primary_assertion: '',
  as_of: '', source_snapshot_id: '', knowledge_snapshot_id: '', limit: 0, positives: [], negatives: [],
  gates: { recall: 1, precision: 1, ndcg: 1 }, fixtures: [], expected_empty: false,
  ...(suite === 'phase0' ? { required_facets: {}, assert_selected_facets: {}, excluded_keys: [] } : { min_overlap: 1, expected_projection_errors: 0 }),
})

const draftFrom = (item, suite = item?.suite ?? item?.target_suite ?? 'phase0') => {
  const definition = item?.definition ?? neutralDefinition(suite)
  return {
    case_id: item?.case_id ?? '', suite, query: item?.query ?? definition.query ?? '', dataset: DATASETS[suite],
    expected_result: item?.expected_result ?? definition.required_behavior ?? '',
    required_positives: (item?.required_positives ?? definition.positives ?? []).join(', '),
    hard_negatives: (item?.hard_negatives ?? definition.negatives ?? []).join(', '),
    gates: JSON.stringify(item?.gates ?? definition.gates, null, 2), advanced: JSON.stringify(definition, null, 2), definition,
    ...(item?.definition_digest ? { base_case_id: item.case_id, base_case_digest: item.definition_digest } : {}),
  }
}

const parseObject = value => { try { const result = JSON.parse(value); return result && typeof result === 'object' && !Array.isArray(result) ? result : null } catch { return null } }
const nonEmpty = value => typeof value === 'string' && value.trim().length > 0
const completeFixture = value => value && ['artifact_id', 'label', 'search_text'].every(key => nonEmpty(value[key]))
const missingRequired = (draft, advanced) => ['case_id', 'query', 'expected_result', 'hard_negatives', ...(advanced?.expected_empty === true ? [] : ['required_positives'])].find(key => !nonEmpty(draft[key]))
const canSave = draft => {
  const gates = parseObject(draft.gates)
  const advanced = parseObject(draft.advanced)
  return Boolean(gates && advanced && !missingRequired(draft, advanced)
    && ['recall', 'precision', 'ndcg'].every(key => Number.isFinite(gates[key]))
    && ['evidence_fixture', 'required_negatives', 'primary_assertion', 'as_of', 'source_snapshot_id', 'knowledge_snapshot_id'].every(key => nonEmpty(advanced[key]))
    && Number.isInteger(advanced.limit) && advanced.limit > 0
    && Array.isArray(advanced.fixtures) && advanced.fixtures.length > 0 && advanced.fixtures.every(completeFixture))
}
const splitList = value => value.split(',').map(item => item.trim()).filter(Boolean)
const completeDefinition = (draft, gates, advanced) => ({
  ...advanced, case_id: draft.case_id, query: draft.query, required_behavior: draft.expected_result,
  positives: splitList(draft.required_positives), negatives: splitList(draft.hard_negatives), gates,
})
const draftRequest = (modal, gates, advanced) => modal.editing
  ? { kind: 'edit', base_case_id: modal.draft.base_case_id, expected_base_digest: modal.draft.base_case_digest, definition: completeDefinition(modal.draft, gates, advanced), actor: 'local-operator' }
  : { kind: 'new', target_suite: modal.draft.suite, definition: completeDefinition(modal.draft, gates, advanced), actor: 'local-operator' }

const draftDossier = draft => ({
  case_id: draft.case_id, suite: draft.target_suite, definition_digest: draft.definition_digest,
  query: draft.definition.query, expected_result: draft.definition.required_behavior, dataset: DATASETS[draft.target_suite],
  cutoff: draft.definition.limit, gates: draft.definition.gates, snapshots: {}, governed: false,
  required_positive_references: [], hard_negative_references: [], json_reference: null,
})

export const createEvaluationLifecycleController = ({ api, getState, setState, draw, activateModal, document, window, randomUUID, setTimer = setTimeout }) => {
  const commit = next => { setState(next); draw() }
  const patch = values => commit(replaceTop(getState(), { ...getState().modalStack.at(-1), ...values }))
  const stillCurrent = instanceId => getState().modalStack.at(-1)?.instanceId === instanceId
  const focus = (selector, instanceId = getState().modalStack.at(-1)?.instanceId) => window.requestAnimationFrame(() => {
    if (stillCurrent(instanceId)) document.querySelector(selector)?.focus({ preventScroll: true })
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
      const dossier = draft.base_case_id ? await api.evaluationCase(draft.base_case_id) : draftDossier(draft)
      open(trigger, await lifecycle(dossier, { savedDraftId: draftId }), '#modal-close')
    } catch (error) { commit({ ...getState(), error: errorMessage(error), errorSource: 'evaluation:lifecycle' }) }
  }
  const showDraft = (trigger, caseId) => {
    const source = getState().evaluationCatalog.cases.find(item => item.case_id === caseId)
    const draft = draftFrom(source)
    const modal = { id: 'evaluation-draft', instanceId: randomUUID(), draft, canSave: canSave(draft), editing: Boolean(source), triggerId: trigger.id || 'add-evaluation-case', scrollY: window.scrollY }
    const top = getState().modalStack.at(-1)
    if (top?.id === 'evaluation-lifecycle') commit(replaceTop(getState(), { ...modal, triggerId: top.triggerId, scrollY: top.scrollY }))
    else open(trigger, modal, '#eval-draft-case_id')
    focus('#eval-draft-case_id')
  }
  const invalid = (message, field) => { patch({ error: message, errorField: field }); focus(`#eval-draft-${field}`) }
  const saveDraft = async () => {
    const modal = getState().modalStack.at(-1)
    const advanced = parseObject(modal.draft.advanced)
    const gates = parseObject(modal.draft.gates)
    if (!advanced) return invalid('Advanced evaluator JSON must be a valid object.', 'advanced')
    if (!gates) return invalid('Objective gates must be valid JSON.', 'gates')
    const missing = missingRequired(modal.draft, advanced)
    if (missing) return invalid(`${missing.replaceAll('_', ' ')} is required.`, missing)
    if (!canSave(modal.draft)) return invalid('Complete the required evaluator fields, snapshots, cutoff, and fixtures before saving.', 'advanced')
    patch({ pendingAction: 'save', error: '', errorField: '' })
    try {
      const saved = await api.saveEvaluationDraft(draftRequest(modal, gates, advanced))
      if (!stillCurrent(modal.instanceId)) return
      const governed = getState().evaluationCatalog.cases.find(item => item.case_id === saved.base_case_id)
      const dossier = governed ? await api.evaluationCase(governed.case_id) : draftDossier(saved)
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
  return Object.freeze({ showCase, showSavedDraft, showDraft, saveDraft, replay, promote, decide,
    updateDraft: (key, value) => {
      const modal = getState().modalStack.at(-1)
      const draft = key === 'suite' && !modal.editing ? draftFrom(null, value) : { ...modal.draft, [key]: value }
      patch({ draft, canSave: canSave(draft), error: '', errorField: '' })
    },
    updateReviewReason: value => patch({ reviewReason: value, reviewError: '' }),
  })
}

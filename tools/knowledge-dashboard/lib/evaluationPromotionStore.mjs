import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { createProcessMutex } from '../../../lib/processMutex.mjs'
import {
  createPromotionDecision, createPromotionPacket, decisionActivity,
  normalizePromotionDecision, normalizePromotionRequest,
  promotionActivity,
} from './evaluationPromotionModel.mjs'
import { createPromotionPersistence } from './evaluationPromotionPersistence.mjs'
import { createPromotionReaders } from './evaluationPromotionReaders.mjs'
import {
  assertCreateRequestBinding, assertDecisionRequestBinding, assertDraftBinding,
  assertDraftDigest, assertDraftMatchesPacket, confinedPromotionId, createEffect,
  createEffectFromPacket, currentGoverned, decisionClaimName, decisionEffect,
  decisionEffectFromRecord, definitionClaimName,
  isSafePromotionId, matchingPromotionReplays, promotionAlreadyExists,
  promotionPersistenceError, replayRequired, requestClaimName, requestConflict,
  samePromotionEffect, stalePromotionDigest, terminalDecision, unknownPromotion,
  validatePromotionRequestRecord,
} from './evaluationPromotionPolicy.mjs'

const requestRecord = (requestId, effect, promotionId) => Object.freeze({
  schema_version: 1, request_id: requestId, effect, promotion_id: promotionId,
})

export async function createEvaluationPromotionStore({
  stateRoot, drafts, replays, catalog, persistActivity = async () => null,
  identity = randomUUID, now = () => new Date().toISOString(),
  afterPromotionPersisted = async () => {}, afterDecisionPersisted = async () => {},
  afterDurableFirstSnapshot = async () => {},
}) {
  const persistence = await createPromotionPersistence(stateRoot)
  const readers = createPromotionReaders(persistence, { stateRoot, catalog })
  const claimsRoot = join(persistence.root, '.claims')
  const mutex = (name, operationType, busyLabel) => createProcessMutex(claimsRoot, name, { operationType, busyLabel })
  const requestMutex = requestId => mutex(requestClaimName(requestId), 'evaluation-promotion.request', 'Evaluation promotion request')
  const getRequest = async requestId => {
    try {
      const record = await persistence.getRequest(requestId)
      return record ? validatePromotionRequestRecord(record, requestId) : null
    } catch (error) { throw promotionPersistenceError(error) }
  }
  const assertBinding = operation => {
    try { return operation() } catch (error) { throw promotionPersistenceError(error) }
  }
  const durableClaims = async () => {
    const decisionEntries = await readers.listDecisionEntries()
    await afterDurableFirstSnapshot()
    const packets = await readers.listPackets()
    const decisions = readers.bindDecisions(decisionEntries, packets)
    return Object.freeze([
      ...packets.map(packet => requestRecord(
        packet.request_id, createEffectFromPacket(packet), packet.promotion_id,
      )),
      ...decisions.map(decision => requestRecord(
        decision.request_id, decisionEffectFromRecord(decision), decision.promotion_id,
      )),
    ])
  }
  const validateRequestBinding = async record => {
    const packet = await readers.getPacket(record.promotion_id)
    if (record.effect.kind === 'create') {
      assertBinding(() => assertCreateRequestBinding(record, packet))
      return
    }
    const decision = await readers.getDecision(packet)
    assertBinding(() => assertDecisionRequestBinding(record, packet, decision))
  }
  const recoverRequest = async (requestId, effect) => {
    const existing = await getRequest(requestId)
    if (existing) {
      await validateRequestBinding(existing)
      if (!samePromotionEffect(existing.effect, effect)) throw requestConflict(requestId)
      return existing
    }
    const matches = (await durableClaims()).filter(record => record.request_id === requestId)
    if (matches.length > 1) {
      throw promotionPersistenceError(new Error(`Multiple durable effects claim request ${requestId}`))
    }
    const recovered = matches[0] ?? null
    if (!recovered) return null
    if (!samePromotionEffect(recovered.effect, effect)) throw requestConflict(requestId)
    try { await persistence.saveRequest(recovered) } catch (error) { throw promotionPersistenceError(error) }
    return recovered
  }
  const list = async () => readers.projections(await readers.listPackets())
  const listResult = async () => readers.listResult()
  const get = async promotionId => {
    if (!isSafePromotionId(promotionId)) throw unknownPromotion(promotionId)
    return readers.projection(await readers.getPacket(promotionId))
  }

  const existingCreate = async (request, effect) => {
    const record = await recoverRequest(request.request_id, effect)
    if (!record) return null
    const packet = await readers.getPacket(record.promotion_id)
    assertBinding(() => assertCreateRequestBinding(record, packet))
    if (!samePromotionEffect(record.effect, effect)) throw requestConflict(request.request_id)
    try { await persistActivity(promotionActivity(packet)) } catch (error) { throw promotionPersistenceError(error) }
    return Object.freeze({ disposition: 'existing', promotion: await readers.projection(packet) })
  }
  const createNew = async (draftId, expectedDraft, request, effect) => {
    const draft = await drafts.get(draftId)
    assertDraftBinding(draft, expectedDraft)
    const matching = matchingPromotionReplays(await replays.list(), draft)
    if (!matching.length) throw replayRequired(draft)
    const governed = await currentGoverned(catalog, draft)
    const existing = (await readers.listPackets()).find(packet =>
      packet.target_suite === draft.target_suite && packet.definition_digest === draft.definition_digest)
    if (existing) throw promotionAlreadyExists(existing)
    const packet = createPromotionPacket({
      promotionId: confinedPromotionId(identity()), request, draft, replays: matching, governed, createdAt: now(),
    })
    try {
      await persistence.savePromotion(packet)
      await afterPromotionPersisted({ packet })
      await persistence.saveRequest(requestRecord(request.request_id, effect, packet.promotion_id))
      await persistActivity(promotionActivity(packet))
    } catch (error) { throw promotionPersistenceError(error) }
    return Object.freeze({ disposition: 'created', promotion: await readers.projectionFrom(packet, null) })
  }

  const create = async (draftId, body) => {
    const request = normalizePromotionRequest(body)
    const effect = createEffect(draftId, request)
    return requestMutex(request.request_id).run(async () => {
      const existing = await existingCreate(request, effect)
      if (existing) return existing
      const draft = await drafts.get(draftId)
      return mutex(definitionClaimName(draft), 'evaluation-promotion.create', 'Evaluation promotion creation')
        .run(() => createNew(draftId, draft, request, effect))
    })
  }

  const existingDecision = async (packet, request, effect) => {
    const record = await recoverRequest(request.request_id, effect)
    if (!record) return null
    const decision = await readers.getDecision(packet)
    assertBinding(() => assertDecisionRequestBinding(record, packet, decision))
    if (!samePromotionEffect(record.effect, effect)) throw requestConflict(request.request_id)
    try { await persistActivity(decisionActivity(decision)) } catch (error) { throw promotionPersistenceError(error) }
    return Object.freeze({ disposition: 'existing', promotion: await readers.projectionFrom(packet, decision) })
  }

  const decideNew = async (packet, request, effect) => {
    const existing = await readers.getDecision(packet)
    if (existing) throw terminalDecision(packet, existing)
    const draft = await drafts.get(packet.draft_id)
    assertDraftMatchesPacket(draft, packet)
    await currentGoverned(catalog, draft)
    const decision = createPromotionDecision({ packet, request, decidedAt: now() })
    try {
      await persistence.appendDecision(decision)
      await afterDecisionPersisted({ packet, decision })
      await persistence.saveRequest(requestRecord(request.request_id, effect, packet.promotion_id))
      await persistActivity(decisionActivity(decision))
    } catch (error) { throw promotionPersistenceError(error) }
    return Object.freeze({ disposition: 'created', promotion: await readers.projectionFrom(packet, decision) })
  }

  const decide = async (promotionId, body) => {
    if (!isSafePromotionId(promotionId)) throw unknownPromotion(promotionId)
    const request = normalizePromotionDecision(body)
    const effect = decisionEffect(promotionId, request)
    return requestMutex(request.request_id).run(async () => {
      const packet = await readers.getPacket(promotionId)
      const existing = await existingDecision(packet, request, effect)
      if (existing) return existing
      if (packet.promotion_digest !== request.expected_promotion_digest) {
        throw stalePromotionDigest(packet, request.expected_promotion_digest)
      }
      return mutex(decisionClaimName(promotionId), 'evaluation-promotion.decide', 'Evaluation promotion decision')
        .run(() => decideNew(packet, request, effect))
    })
  }

  return Object.freeze({ create, decide, get, list, listResult })
}

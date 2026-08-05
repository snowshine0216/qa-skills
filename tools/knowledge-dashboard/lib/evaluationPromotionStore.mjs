import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { createProcessMutex } from '../../../lib/processMutex.mjs'
import {
  createPromotionDecision, createPromotionPacket, decisionActivity,
  normalizePromotionDecision, normalizePromotionRequest, projectPromotion,
  promotionActivity,
} from './evaluationPromotionModel.mjs'
import { createPromotionPersistence } from './evaluationPromotionPersistence.mjs'
import { validatePromotionDecision, validatePromotionPacket } from './evaluationPromotionValidation.mjs'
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

const createReaders = persistence => {
  const checkedDecision = (decision, packet, sourceId = packet.promotion_id) =>
    validatePromotionDecision(decision, packet, sourceId)
  const listPackets = async () => {
    try {
      return (await persistence.listPromotionEntries())
        .map(entry => validatePromotionPacket(entry.record, entry.source_id))
    } catch (error) {
      throw promotionPersistenceError(error)
    }
  }
  const getPacket = async promotionId => {
    let packet
    try { packet = await persistence.getPromotion(promotionId) } catch (error) { throw promotionPersistenceError(error) }
    if (!packet) throw unknownPromotion(promotionId)
    try { return validatePromotionPacket(packet, promotionId) } catch (error) { throw promotionPersistenceError(error) }
  }
  const getDecision = async packet => {
    try { return checkedDecision(await persistence.getDecision(packet.promotion_id), packet) } catch (error) {
      throw promotionPersistenceError(error)
    }
  }
  const listDecisions = async packets => {
    try {
      const byId = new Map(packets.map(packet => [packet.promotion_id, packet]))
      return (await persistence.listDecisionEntries()).flatMap(entry => {
        if (entry.records.length > 1) throw new Error('Promotion has multiple terminal decisions')
        if (!entry.records.length) return []
        const packet = byId.get(entry.source_id)
        if (!packet) throw new Error(`Promotion decision source "${entry.source_id}" has no packet`)
        return [checkedDecision(entry.records[0], packet, entry.source_id)]
      })
    } catch (error) { throw promotionPersistenceError(error) }
  }
  const projection = async packet => projectPromotion(packet, await getDecision(packet))
  return Object.freeze({ projection, listPackets, getPacket, getDecision, listDecisions })
}

export async function createEvaluationPromotionStore({
  stateRoot, drafts, replays, catalog, persistActivity = async () => null,
  identity = randomUUID, now = () => new Date().toISOString(),
  afterPromotionPersisted = async () => {}, afterDecisionPersisted = async () => {},
}) {
  const persistence = await createPromotionPersistence(stateRoot)
  const readers = createReaders(persistence)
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
    const packets = await readers.listPackets()
    const decisions = await readers.listDecisions(packets)
    return Object.freeze([
      ...packets.map(packet => requestRecord(
        packet.request_id, createEffectFromPacket(packet), packet.promotion_id,
      )),
      ...decisions.map(decision => requestRecord(
        decision.request_id, decisionEffectFromRecord(decision), decision.promotion_id,
      )),
    ])
  }
  const recoverRequest = async (requestId, effect) => {
    const existing = await getRequest(requestId)
    if (existing) return existing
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
  const list = async () => Promise.all((await readers.listPackets()).map(readers.projection))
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
    return Object.freeze({ disposition: 'created', promotion: projectPromotion(packet) })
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
    return Object.freeze({ disposition: 'existing', promotion: projectPromotion(packet, decision) })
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
    return Object.freeze({ disposition: 'created', promotion: projectPromotion(packet, decision) })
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

  return Object.freeze({ create, decide, get, list })
}

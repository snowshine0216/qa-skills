import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { createProcessMutex } from '../../../lib/processMutex.mjs'
import {
  createPromotionDecision, createPromotionPacket, decisionActivity,
  normalizePromotionDecision, normalizePromotionRequest, projectPromotion,
  promotionActivity, validatePromotionDecision, validatePromotionPacket,
} from './evaluationPromotionModel.mjs'
import { createPromotionPersistence } from './evaluationPromotionPersistence.mjs'
import {
  assertDraftBinding, assertDraftDigest, assertDraftMatchesPacket, confinedPromotionId, createEffect,
  currentGoverned, decisionClaimName, decisionEffect, definitionClaimName,
  isSafePromotionId, matchingPromotionReplays, promotionAlreadyExists,
  promotionPersistenceError, replayRequired, requestClaimName, requestConflict,
  samePromotionEffect, stalePromotionDigest, terminalDecision, unknownPromotion,
  validatePromotionRequestRecord,
} from './evaluationPromotionPolicy.mjs'

const requestRecord = (requestId, effect, promotionId) => Object.freeze({
  schema_version: 1, request_id: requestId, effect, promotion_id: promotionId,
})

const createReaders = persistence => {
  const checkedDecision = (decision, packet) => validatePromotionDecision(decision, packet)
  const projection = async raw => {
    try {
      const packet = validatePromotionPacket(raw)
      return projectPromotion(packet, checkedDecision(await persistence.getDecision(packet.promotion_id), packet))
    } catch (error) { throw promotionPersistenceError(error) }
  }
  const listPackets = async () => {
    try { return (await persistence.listPromotions()).map(validatePromotionPacket) } catch (error) {
      throw promotionPersistenceError(error)
    }
  }
  const getPacket = async promotionId => {
    let packet
    try { packet = await persistence.getPromotion(promotionId) } catch (error) { throw promotionPersistenceError(error) }
    if (!packet) throw unknownPromotion(promotionId)
    try { return validatePromotionPacket(packet) } catch (error) { throw promotionPersistenceError(error) }
  }
  return Object.freeze({ checkedDecision, projection, listPackets, getPacket })
}

export async function createEvaluationPromotionStore({
  stateRoot, drafts, replays, catalog, persistActivity = async () => null,
  identity = randomUUID, now = () => new Date().toISOString(),
}) {
  const persistence = await createPromotionPersistence(stateRoot)
  const readers = createReaders(persistence)
  const claimsRoot = join(persistence.root, '.claims')
  const mutex = (name, operationType, busyLabel) => createProcessMutex(claimsRoot, name, { operationType, busyLabel })
  const requestMutex = requestId => mutex(requestClaimName(requestId), 'evaluation-promotion.request', 'Evaluation promotion request')
  const getRequest = async requestId => {
    try {
      const record = await persistence.getRequest(requestId)
      return record ? validatePromotionRequestRecord(record) : null
    } catch (error) { throw promotionPersistenceError(error) }
  }

  const list = async () => Promise.all((await readers.listPackets()).map(readers.projection))
  const get = async promotionId => {
    if (!isSafePromotionId(promotionId)) throw unknownPromotion(promotionId)
    return readers.projection(await readers.getPacket(promotionId))
  }

  const existingCreate = async (request, effect) => {
    let record = await getRequest(request.request_id)
    if (!record) {
      const recovered = (await readers.listPackets()).find(packet => packet.request_id === request.request_id)
      if (!recovered) return null
      record = requestRecord(request.request_id, effect, recovered.promotion_id)
      await persistence.saveRequest(record)
    }
    if (!samePromotionEffect(record.effect, effect)) throw requestConflict(request.request_id)
    const packet = await readers.getPacket(record.promotion_id)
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
    let record = await getRequest(request.request_id)
    if (!record) {
      const recovered = readers.checkedDecision(await persistence.getDecision(packet.promotion_id), packet)
      if (recovered?.request_id !== request.request_id) return null
      record = requestRecord(request.request_id, effect, packet.promotion_id)
      await persistence.saveRequest(record)
    }
    if (!samePromotionEffect(record.effect, effect)) throw requestConflict(request.request_id)
    const decision = readers.checkedDecision(await persistence.getDecision(record.promotion_id), packet)
    if (!decision) throw promotionPersistenceError(new Error('Promotion decision request references a missing effect'))
    try { await persistActivity(decisionActivity(decision)) } catch (error) { throw promotionPersistenceError(error) }
    return Object.freeze({ disposition: 'existing', promotion: projectPromotion(packet, decision) })
  }

  const decideNew = async (packet, request, effect) => {
    const existing = readers.checkedDecision(await persistence.getDecision(packet.promotion_id), packet)
    if (existing) throw terminalDecision(packet, existing)
    const draft = await drafts.get(packet.draft_id)
    assertDraftMatchesPacket(draft, packet)
    await currentGoverned(catalog, draft)
    const decision = createPromotionDecision({ packet, request, decidedAt: now() })
    try {
      await persistence.appendDecision(decision)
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

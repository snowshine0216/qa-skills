import { realpath } from 'node:fs/promises'
import { readEvaluationPromotionApplyAttemptEntries } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationPromotionApplyAttempt.mjs'
import { projectPromotion } from './evaluationPromotionModel.mjs'
import { promotionPersistenceError, unknownPromotion } from './evaluationPromotionPolicy.mjs'
import {
  bindEvaluationPromotionAttempts,
  reconcileEvaluationPromotion,
} from './evaluationPromotionReconciliation.mjs'
import { validatePromotionDecision, validatePromotionPacket } from './evaluationPromotionValidation.mjs'

export const createPromotionReaders = (persistence, { stateRoot, catalog }) => {
  const checkedDecision = (decision, packet, sourceId = packet.promotion_id) =>
    validatePromotionDecision(decision, packet, sourceId)
  const listPackets = async () => {
    try {
      return (await persistence.listPromotionEntries())
        .map(entry => validatePromotionPacket(entry.record, entry.source_id))
    } catch (error) { throw promotionPersistenceError(error) }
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
  const listDecisionEntries = async () => {
    try { return await persistence.listDecisionEntries() } catch (error) { throw promotionPersistenceError(error) }
  }
  const bindDecisions = (entries, packets) => {
    try {
      const byId = new Map(packets.map(packet => [packet.promotion_id, packet]))
      return entries.flatMap(entry => {
        if (entry.records.length > 1) throw new Error('Promotion has multiple terminal decisions')
        if (!entry.records.length) return []
        const packet = byId.get(entry.source_id)
        if (!packet) throw new Error(`Promotion decision source "${entry.source_id}" has no packet`)
        return [checkedDecision(entry.records[0], packet, entry.source_id)]
      })
    } catch (error) { throw promotionPersistenceError(error) }
  }
  const projectionContext = async packets => {
    try {
      const canonicalStateRoot = await realpath(stateRoot)
      const [entries, governed] = await Promise.all([
        readEvaluationPromotionApplyAttemptEntries(canonicalStateRoot),
        catalog.list(),
      ])
      return Object.freeze({
        attempts: bindEvaluationPromotionAttempts(entries, packets),
        cases: governed.cases,
      })
    } catch (error) { throw promotionPersistenceError(error) }
  }
  const reconcile = (packet, decision, context) => {
    try {
      const promotion = projectPromotion(packet, decision)
      return reconcileEvaluationPromotion({
        promotion,
        attempts: context.attempts.get(packet.promotion_id) ?? [],
        cases: context.cases,
        stateRoot,
      })
    } catch (error) { throw promotionPersistenceError(error) }
  }
  const projections = async packets => {
    const [decisions, context] = await Promise.all([
      Promise.all(packets.map(getDecision)),
      projectionContext(packets),
    ])
    return packets.map((packet, index) => reconcile(packet, decisions[index], context))
  }
  const projectionFrom = async (packet, decision) => {
    const packets = await listPackets()
    return reconcile(packet, decision, await projectionContext(packets))
  }
  const projection = async packet => projectionFrom(packet, await getDecision(packet))
  return Object.freeze({
    projection, projectionFrom, projections,
    listPackets, getPacket, getDecision, listDecisionEntries, bindDecisions,
  })
}

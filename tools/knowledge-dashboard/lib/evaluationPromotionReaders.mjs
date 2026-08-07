import { realpath } from 'node:fs/promises'
import { readEvaluationPromotionApplyAttemptEntries } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationPromotionApplyAttempt.mjs'
import { projectPromotion } from './evaluationPromotionModel.mjs'
import { promotionPersistenceError, unknownPromotion } from './evaluationPromotionPolicy.mjs'
import {
  bindEvaluationPromotionAttempts,
  partitionEvaluationPromotionAttempts,
  reconcileEvaluationPromotion,
} from './evaluationPromotionReconciliation.mjs'
import { validatePromotionDecision, validatePromotionPacket } from './evaluationPromotionValidation.mjs'
import { validatePersistedPromotion } from './evaluationPromotionSchemas.mjs'

export const createPromotionReaders = (persistence, { stateRoot, catalog }) => {
  const strictPersistenceError = error => ['INVALID_PERSISTED_PROMOTION', 'AMBIGUOUS_PROMOTION_SCHEMA'].includes(error?.code)
    ? promotionPersistenceError(new Error(error.message))
    : promotionPersistenceError(error)
  const checkedDecision = (decision, packet, sourceId = packet.promotion_id) =>
    validatePromotionDecision(decision, packet, sourceId)
  const listPackets = async () => {
    try {
      return (await persistence.listPromotionEntries())
        .map(entry => validatePromotionPacket(entry.record, entry.source_id))
    } catch (error) { throw strictPersistenceError(error) }
  }
  const listValidatedEntries = async () => {
    try { return await persistence.listPromotionEntries() } catch (error) { throw promotionPersistenceError(error) }
  }
  const getPacket = async promotionId => {
    let packet
    try { packet = await persistence.getPromotion(promotionId) } catch (error) { throw promotionPersistenceError(error) }
    if (!packet) throw unknownPromotion(promotionId)
    try { return validatePromotionPacket(packet, promotionId) } catch (error) { throw strictPersistenceError(error) }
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
  const listProjectionContext = async packets => {
    try {
      const canonicalStateRoot = await realpath(stateRoot)
      const [entries, governed] = await Promise.all([
        readEvaluationPromotionApplyAttemptEntries(canonicalStateRoot),
        catalog.list(),
      ])
      const binding = partitionEvaluationPromotionAttempts(entries, packets)
      return Object.freeze({
        attempts: binding.attempts,
        cases: governed.cases,
        diagnostics: binding.diagnostics,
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
  const diagnostic = (entry, error) => Object.freeze({
    promotion_id: /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/.test(entry.record?.promotion_id ?? '')
      ? entry.record.promotion_id
      : null,
    source_id: entry.source_id,
    code: error.code ?? 'INVALID_PERSISTED_PROMOTION',
    message: error.message,
  })
  const listResult = async () => {
    const entries = await listValidatedEntries()
    const outcomes = entries.map(entry => {
      try {
        const persisted = entry.record?.schema_version === 1
          ? validatePersistedPromotion(entry.record, entry.source_id)
          : Object.freeze({
              packet: validatePromotionPacket(entry.record, entry.source_id),
              evidence_schema: 'v2', compatibility: 'current',
              replay_evidence: Object.freeze({ source: 'packet', limitation: null }),
            })
        return Object.freeze({ entry, persisted })
      } catch (error) {
        return Object.freeze({ entry, error })
      }
    })
    const valid = outcomes.filter(outcome => outcome.persisted)
    const packets = valid.map(outcome => outcome.persisted.packet)
    const context = await listProjectionContext(packets)
    const promotions = await Promise.all(valid.map(async outcome => {
      try {
        const decision = await getDecision(outcome.persisted.packet)
        return reconcile({
          ...projectPromotion(outcome.persisted.packet, decision),
          evidence_schema: outcome.persisted.evidence_schema,
          compatibility: outcome.persisted.compatibility,
          replay_evidence: outcome.persisted.replay_evidence,
        }, decision, context)
      } catch (error) { return diagnostic(outcome.entry, error) }
    }))
    return Object.freeze({
      promotions: Object.freeze(promotions.filter(item => !Object.hasOwn(item, 'code'))),
      diagnostics: Object.freeze([
        ...outcomes.filter(outcome => outcome.error).map(outcome => diagnostic(outcome.entry, outcome.error)),
        ...context.diagnostics,
        ...promotions.filter(item => Object.hasOwn(item, 'code')),
      ]),
    })
  }
  return Object.freeze({
    projection, projectionFrom, projections, listResult,
    listPackets, getPacket, getDecision, listDecisionEntries, bindDecisions,
  })
}

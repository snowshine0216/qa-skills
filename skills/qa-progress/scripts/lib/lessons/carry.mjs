import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex } from '../ledger/index.mjs'
import { planPromotions, gapMinerGate } from './promotion.mjs'
import { recordOpportunities } from './opportunity.mjs'
import { preventionClaim, stageCompletion, visibleStages } from './stages.mjs'

const INDEX = 'lesson-carry'

export async function carryLessons(input, { store, knowledgeOwner }) {
  if (!input?.now || !input.actor) throw new Error('INVALID_REQUEST')
  const envelope = { actor: input.actor, recordedAt: input.now }
  const { promotions, rejected } = planPromotions(input.lessons)
  let promoted = []
  for (const item of promotions) {
    const result = await knowledgeOwner.promote(item)
    promoted = [...promoted, { ...item, ...result }]
  }
  const opportunities = input.opportunities !== undefined || (input.lessons ?? []).some(item => item.decision === 'accept')
    ? recordOpportunities(input.opportunities ?? [], input.effects ?? {})
    : { opportunities: [], effects: { plansRewritten: 0 } }
  const stages = input.stages ? stageCompletion(input.stages) : undefined
  const payload = { promotions: promoted, rejected, gapMiner: gapMinerGate(input.gapMiner),
    opportunities: opportunities.opportunities, effects: opportunities.effects,
    stagesVisible: visibleStages({ lessons: input.lessons ?? [], proposals: input.proposals ?? [],
      regressions: input.regressions ?? [] }),
    ...(stages ? { stages } : {}),
    ...(input.cause ? { cause: { state: input.cause.state, establishedRootCause: input.cause.state === 'established' } } : {}),
    ...(input.preventionClaim ? { prevention: preventionClaim(input.preventionClaim) } : {}) }
  const id = `qp-lesson-carry-${digestValue({ now: input.now, lessons: input.lessons ?? null, opportunities: input.opportunities ?? null, stages: input.stages ?? null, at: input.actor })}`
  const saved = await appendAccepted(store, { id, kind: 'qa-progress-lesson-carry', sourceKey: `lesson-carry:${id}`,
    payload: { schema: 'qa-progress/v1', type: 'lesson-carry', ...payload } }, envelope)
  await verifiedReadback(store, saved)
  await addToIndex(store, INDEX, [id], envelope)
  return { apiVersion: 'qa-progress/v1', operation: 'carry-lessons', exitCode: 0, ...payload }
}

export function createKnowledgeOwner(root) {
  return {
    async promote(item) {
      // Boundary stand-in for strategy-knowledge promote: records the join only.
      return { state: 'promoted', knowledgeRoot: root, article: item.article }
    },
  }
}

import { SCHEMA_VERSION } from './schema.mjs'
import { keepProposals } from './filter.mjs'
import { mergeByQuestionIdentity } from './merge.mjs'
import { askedItemsFromGroup, synthesizedApplicabilityItems } from './item.mjs'
import { sortClarificationItems } from './priority.mjs'

export function buildClarificationPacket({
  featureId,
  askedAt,
  proposals = [],
  spine = {},
  featureType = null,
  legacyReference = null,
} = {}) {
  const kept = keepProposals(proposals, { featureType, legacyReference })
  const fromProposals = mergeByQuestionIdentity(kept, featureId).flatMap(askedItemsFromGroup)
  const items = sortClarificationItems([
    ...fromProposals,
    ...synthesizedApplicabilityItems({
      spine,
      keptProposals: kept,
      existingItems: fromProposals,
      featureId,
    }),
  ])
  const packet = {
    schema_version: SCHEMA_VERSION,
    feature_id: featureId,
    asked_at: askedAt,
    items,
  }
  return { packet, proceed: items.length === 0 }
}

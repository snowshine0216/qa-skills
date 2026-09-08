import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { claimsFromProposals } from './closedClaims.mjs'
import { clarificationClaimsPath } from './claims.mjs'
import { proposalsWithMissingCores } from './missingCores.mjs'

export async function persistMissingCores({
  runDir, env = {}, proposals, decisions, featureId,
} = {}) {
  const claims = claimsFromProposals(proposals, decisions, featureId)
  const next = proposalsWithMissingCores(proposals, claims, featureId)
  if (next.length === (proposals || []).length) return { proposals, claims }
  await writeJsonAtomic(clarificationClaimsPath(runDir, env), next)
  return { proposals: next, claims: claimsFromProposals(next, decisions, featureId) }
}

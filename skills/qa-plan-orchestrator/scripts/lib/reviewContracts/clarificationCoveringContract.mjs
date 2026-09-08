import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { claimsFromProposals } from '../clarification/closedClaims.mjs'
import { loadClarificationProposals } from '../clarification/claims.mjs'
import { joinCoverings } from '../clarification/coveringJoin.mjs'
import { loadClarificationDecisions } from '../clarification/overlayIo.mjs'

function loadCoveringProposals(runDir) {
  const path = join(runDir, 'clarification', 'candidate_claims.json')
  if (!existsSync(path)) return []
  return loadClarificationProposals({ runDir })
}

export function validateClarificationCovering({ featureId, runDir, planText }) {
  let proposals
  try {
    proposals = loadCoveringProposals(runDir)
  } catch (error) {
    return { ok: false, failures: [error.message] }
  }
  const decisions = loadClarificationDecisions(runDir)
  const claims = claimsFromProposals(proposals, decisions, featureId)
  const joined = joinCoverings({ featureId, planText, claims })
  return { ok: joined.ok, failures: joined.failures }
}

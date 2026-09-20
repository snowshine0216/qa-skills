import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { planSha256 } from '../automationRequirements/schema.mjs'
import { isSimplifiedGenerator } from '../generator/simplifiedSkip.mjs'
import { isPhasePast } from '../workflowState/phaseOrder.mjs'
import { persistMissingCores } from './missingCoresIo.mjs'
import {
  CLOSURE_FILENAME,
  buildClarificationClosure,
  clarificationDigest,
} from './closure.mjs'
import { joinCoverings } from './coveringJoin.mjs'
import { loadClarificationDecisions } from './overlayIo.mjs'
import { loadClarificationProposals } from './claims.mjs'
import { buildClarificationPacket } from './packet.mjs'
import { keepAskedItems } from './keepAsked.mjs'
import { emitClarificationRound } from './emitRound.mjs'
import { clarificationUnresolvedError } from './gate.mjs'

function loadPublicationProposals(runDir, env) {
  const path = join(runDir, 'clarification', 'candidate_claims.json')
  if (!existsSync(path)) return []
  return loadClarificationProposals({ runDir, env: { ...env, TEST_SPAWN_OUTPUT_MODE: 'materialize' } })
}

function includeCheckIds(runDir, featureId, task) {
  if (isSimplifiedGenerator(task)) return false
  const path = join(runDir, 'context', `coverage_ledger_${featureId}.json`)
  if (!existsSync(path)) return false
  try {
    return Array.isArray(JSON.parse(readFileSync(path, 'utf8')).risk_vectors)
  } catch {
    return false
  }
}

export function closureClaims(claims, coverings) {
  const byKey = new Map(coverings.map((row) => [row.claim_key, row]))
  return claims.map((claim) => {
    const covering = byKey.get(claim.claim_key)
    return {
      claim_key: claim.claim_key,
      covering_kind: covering.covering_kind,
      covering_ids: covering.covering_ids,
      expected_sha256: covering.expected_sha256,
      properties: claim.properties,
    }
  })
}

function refuse(message) {
  throw new Error(`phase-7 refuses promotion: ${message}`)
}

async function reopenClarificationHalt({ featureId, runDir, proposals, decisions, persistHalt }) {
  const built = buildClarificationPacket({ featureId, proposals })
  const filtered = keepAskedItems(built.packet.items, decisions)
  const items = filtered.length > 0 ? filtered : built.packet.items
  if (items.length === 0) return false
  const packet = { ...built.packet, items }
  const emitted = await emitClarificationRound({ runDir, packet, resumeVerb: 'resume', featureId })
  const error = clarificationUnresolvedError(readFileSync(emitted.halt_path, 'utf8'))
  if (persistHalt) await persistHalt(error)
  throw error
}

async function refuseOrReopenUnresolved({ featureId, runDir, proposals, decisions, persistHalt, task }) {
  if (isPhasePast(task?.current_phase, 'phase_clarification')) {
    const reopened = await reopenClarificationHalt({
      featureId, runDir, proposals, decisions, persistHalt,
    })
    if (!reopened) {
      const error = clarificationUnresolvedError('HALT_CLARIFICATION_UNRESOLVED\n')
      if (persistHalt) await persistHalt(error)
      throw error
    }
  }
  refuse('clarification is unresolved')
}

export async function writeClarificationClosure(runDir, closure) {
  const path = join(runDir, CLOSURE_FILENAME)
  await writeJsonAtomic(path, closure)
  return path
}

export async function assertPublicationClosure({
  featureId,
  planText,
  runDir,
  task = null,
  now = new Date().toISOString(),
  env = {},
  persistHalt,
} = {}) {
  const loaded = loadPublicationProposals(runDir, env)
  const decisions = loadClarificationDecisions(runDir)
  const { proposals, claims } = await persistMissingCores({
    runDir, env, proposals: loaded, decisions, featureId,
  })
  if (claims.some((claim) => claim.unresolved)) {
    await refuseOrReopenUnresolved({
      featureId, runDir, proposals, decisions, persistHalt, task,
    })
  }
  const joined = joinCoverings({
    featureId,
    planText,
    claims,
    includeCheckIds: includeCheckIds(runDir, featureId, task),
  })
  if (!joined.ok) refuse(joined.failures.join('; '))
  const claimsProof = closureClaims(claims, joined.coverings)
  const closure = buildClarificationClosure({
    featureId,
    planSha256: planSha256(planText),
    claims: claimsProof,
    now,
  })
  return {
    closure,
    clarification_sha256: clarificationDigest(claimsProof),
    coverings: joined.coverings,
  }
}

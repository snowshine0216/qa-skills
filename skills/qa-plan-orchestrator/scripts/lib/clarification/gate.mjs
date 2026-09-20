import { existsSync, readFileSync } from 'node:fs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { buildClarificationPacket } from './packet.mjs'
import { emitClarificationRound } from './emitRound.mjs'
import { ingestClarificationRound } from './ingest.mjs'
import { loadOrDispatchClarificationProposals } from './analysisDispatch.mjs'
import { keepAskedItems } from './keepAsked.mjs'
import { persistMissingCores } from './missingCoresIo.mjs'
import { loadClarificationDecisions, overlayLiveSpine } from './overlayIo.mjs'
import { runWithRecapture } from './recapture.mjs'
import { reopenClarificationQuestions } from './reask.mjs'
import { decisionsPath, outstandingPath } from './roundPaths.mjs'
import { loadSpineClarificationCoverage, pendingSpineObligations, spineClarificationCoveragePath, validateSpineClarificationCoverage, validateSpineClarificationResolutionRequest } from '../spineEvidence/spineClarificationCoverage.mjs'
import { resealCurrentSpineCoverage } from '../spineEvidence/resealCurrentSpineCoverage.mjs'
import { bindSpinePendingQuestions } from './spinePendingBridge.mjs'

export function clarificationUnresolvedError(haltText) {
  const error = new Error(haltText)
  error.name = 'ClarificationUnresolvedHalt'
  error.code = 9
  return error
}

function outstandingExists(runDir) {
  return existsSync(outstandingPath(runDir))
}

async function applyReask(runDir, decisions, reaskIds) {
  const ids = Array.isArray(reaskIds) ? reaskIds.filter(Boolean) : []
  if (ids.length === 0) return decisions
  const next = reopenClarificationQuestions(decisions, ids)
  await writeJsonAtomic(decisionsPath(runDir), next)
  return next
}

async function haltUnresolved({ runDir, packet, resumeVerb, featureId, persistHalt }) {
  const emitted = await emitClarificationRound({ runDir, packet, resumeVerb, featureId })
  const error = clarificationUnresolvedError(readFileSync(emitted.halt_path, 'utf8'))
  if (persistHalt) await persistHalt(error)
  throw error
}

async function recaptureAndIngest({
  runDir, recapture, outstanding, frozenBound, workbookPath, env, now, spine, reaskIds,
}) {
  await runWithRecapture({ runDir, recapture, shouldRecapture: outstanding && !frozenBound })
  let decisions = loadClarificationDecisions(runDir)
  await overlayLiveSpine(runDir, decisions, spine)
  if (outstanding) {
    await ingestClarificationRound({ runDir, workbookPath, env, now })
    decisions = loadClarificationDecisions(runDir)
  }
  return applyReask(runDir, decisions, reaskIds)
}

async function packetForGate({ featureId, runDir, env, proposals, askedAt, now, spine, decisions }) {
  const liveSpine = await overlayLiveSpine(runDir, decisions, spine)
  let pending = pendingSpineObligations(runDir)
  const loaded = await loadOrDispatchClarificationProposals({
    proposals, runDir, env, featureId,
    featureType: env.FQPO_FEATURE_TYPE || null,
    legacyReference: env.FQPO_LEGACY_REFERENCE || null,
    pendingSpineObligations: pending,
  })
  const built = buildClarificationPacket({
    featureId,
    askedAt: askedAt || now,
    proposals: loaded,
    spine: liveSpine,
    featureType: env.FQPO_FEATURE_TYPE || null,
    legacyReference: env.FQPO_LEGACY_REFERENCE || null,
  })
  let coverageArtifact = loadSpineClarificationCoverage(runDir)
  if (pending.length > 0) {
    const boundCoverage = bindSpinePendingQuestions(coverageArtifact, pending, built.packet)
    await writeJsonAtomic(spineClarificationCoveragePath(runDir), boundCoverage)
    coverageArtifact = loadSpineClarificationCoverage(runDir)
  }
  if ((coverageArtifact?.mappings ?? []).some((row) => row.disposition === 'source_resolution')) {
    const request = validateSpineClarificationResolutionRequest({ coverage: coverageArtifact, pending })
    if (!request.ok) throw new Error(`SPINE_CLARIFICATION_COVERAGE_MISSING: ${request.failures.join('; ')}`)
    await resealCurrentSpineCoverage({ featureId, runDir, env })
    pending = pendingSpineObligations(runDir)
    coverageArtifact = loadSpineClarificationCoverage(runDir)
  }
  const coverage = validateSpineClarificationCoverage({
    coverage: coverageArtifact, pending, packet: built.packet,
  })
  if (!coverage.ok) throw new Error(`SPINE_CLARIFICATION_COVERAGE_MISSING: ${coverage.failures.join('; ')}`)
  return {
    packet: { ...built.packet, items: keepAskedItems(built.packet.items, decisions) },
    proposals: loaded,
    spine: liveSpine,
  }
}

function haltPacketForUnresolved(rebuilt, decisions) {
  const filtered = { ...rebuilt.packet, items: keepAskedItems(rebuilt.packet.items, decisions) }
  if (filtered.items.length > 0) return filtered
  return rebuilt.packet
}

async function throwUnresolvedHalt({ persistHalt, haltText = 'HALT_CLARIFICATION_UNRESOLVED\n' }) {
  const error = clarificationUnresolvedError(haltText)
  if (persistHalt) await persistHalt(error)
  throw error
}

async function haltMissingCores({
  featureId, runDir, env, proposals, decisions, packet, askedAt, now, spine,
  resumeVerb, persistHalt,
}) {
  const appended = await persistMissingCores({ runDir, env, proposals, decisions, featureId })
  if (!appended.claims.some((claim) => claim.unresolved)) return { proceed: true, packet }
  const rebuilt = buildClarificationPacket({
    featureId,
    askedAt: askedAt || now,
    proposals: appended.proposals,
    spine,
    featureType: env.FQPO_FEATURE_TYPE || null,
    legacyReference: env.FQPO_LEGACY_REFERENCE || null,
  })
  const next = haltPacketForUnresolved(rebuilt, decisions)
  if (next.items.length === 0) await throwUnresolvedHalt({ persistHalt })
  await haltUnresolved({ runDir, packet: next, resumeVerb, featureId, persistHalt })
}

export async function runClarificationGate({
  featureId, runDir, resumeVerb = 'resume', recapture, proposals, reaskIds = [],
  workbookPath = null, env = {}, now, askedAt, spine = {}, frozenBound = false, persistHalt,
} = {}) {
  const outstanding = outstandingExists(runDir)
  const decisions = await recaptureAndIngest({
    runDir, recapture, outstanding, frozenBound, workbookPath, env, now, spine, reaskIds,
  })
  const built = await packetForGate({
    featureId, runDir, env, proposals, askedAt, now, spine, decisions,
  })
  if (built.packet.items.length > 0) {
    await haltUnresolved({ runDir, packet: built.packet, resumeVerb, featureId, persistHalt })
  }
  return haltMissingCores({
    featureId, runDir, env, proposals: built.proposals, decisions, packet: built.packet,
    askedAt, now, spine: built.spine, resumeVerb, persistHalt,
  })
}

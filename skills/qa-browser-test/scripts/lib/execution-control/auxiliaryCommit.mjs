import { realpath, readFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { appendObjectEndEvent } from '../unit-commit/eventsLogger.mjs'
import { assertAttemptOwnsLatestStart } from '../unit-commit/unitLifecycleOwnership.mjs'
import { copyStagedScreenshots, screenshotHopPaths } from '../unit-commit/screenshotHop.mjs'
import { readStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { readRuntimeBinding } from '../dispatch-control/runtimeTerminationLedger.mjs'
import { aggregateRunUsage } from '../run-reporting/runUsageAggregator.mjs'
import { assertKnownAuxiliary, publishAuxiliaryEffect } from './auxiliaryLifecycle.mjs'
import { assertExistingTerminalPublications, assertFreshTerminalPublications, collectAuxiliaryUsage, readExplorationCancellationAuthority, screenshotPublicationReceipts,
  validateExplorationTerminalResult } from './auxiliaryUsage.mjs'
import { finalizeExplorationTerminal, readSettledExplorationManifest } from './auxiliaryTerminalLifecycle.mjs'
import { appendControllerEvent, readControllerEvents } from './controllerRepository.mjs'
import { reprobeRequestAuthority } from './auxiliaryWork.mjs'
import { projectBehavioralCandidates } from '../exploration/behavioralCandidate.mjs'
import { canonicalResultSha256 } from '../unit-commit/currentGenerationFence.mjs'
import { terminateInFlightActionPermit } from '../exploration/actionBudget.mjs'
const OUTCOMES = new Set(['passed', 'failed', 'blocked', 'inconclusive', 'cancelled', 'budget_exhausted']), fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })
async function confinedEvidence(runDir, auxId, generation, refs) {
  const root = await realpath(join(runDir, 'auxiliary', auxId, 'attempts', String(generation)))
  for (const ref of refs ?? []) {
    const path = await realpath(join(runDir, ref)).catch(() => null)
    const rel = path && relative(root, path)
    if (!path || !rel || rel === '..' || rel.startsWith(`..${sep}`)) {
      throw fail('AUXILIARY_EVIDENCE_INVALID', `invalid evidence ${ref}`)
    }
  }
}
function assertPassedAuthority(manifest, result) {
  if (!['readiness', 'reprobe'].includes(manifest.subtype) || result.outcome !== 'passed') return
  if (result.source_fingerprint === manifest.source_fingerprint
      && canonicalLeanJson(result.oracle) === canonicalLeanJson(manifest.body.oracle)) return
  const code = manifest.subtype === 'reprobe'
    ? 'AUXILIARY_REPROBE_AUTHORITY_INVALID' : 'AUXILIARY_READINESS_AUTHORITY_INVALID'
  throw fail(code, 'pass must match frozen fingerprint and oracle')
}
async function validateResult(runDir, manifest, result, auxId, generation, cancellation) {
  if (result?.schema_version !== 'qbt-auxiliary-result/v1' || result.run_id !== manifest.run_id
      || result.aux_id !== auxId || result.generation !== generation
      || result.proposal_digest !== manifest.proposal_digest
      || canonicalLeanJson(result.scope) !== canonicalLeanJson(manifest.scope)
      || result.reset_epoch !== manifest.reset_epoch || !OUTCOMES.has(result.outcome)
      || !Array.isArray(result.observations) || !Array.isArray(result.evidence_refs)) {
    throw fail('AUXILIARY_RESULT_INVALID', 'result does not match its frozen auxiliary attempt')
  }
  const started = Date.parse(result.started_at), finished = Date.parse(result.finished_at)
  const canonicalTimes = Number.isFinite(started) && Number.isFinite(finished)
    && new Date(started).toISOString() === result.started_at
    && new Date(finished).toISOString() === result.finished_at && finished >= started
  const measured = result.active_seconds
  const activeValid = measured === null
    ? result.active_seconds_provenance === 'unavailable'
    : Number.isFinite(measured) && measured >= 0 && measured <= manifest.budgets.max_active_seconds
      && measured * 1000 <= finished - started
  const usageValid = result.usage === null
    ? result.usage_provenance === 'unavailable'
    : result.usage && typeof result.usage === 'object'
      && ['input_tokens', 'output_tokens', 'usd_estimate'].every((key) => (
        result.usage[key] === undefined || (Number.isFinite(result.usage[key]) && result.usage[key] >= 0)
      ))
  const reservation = await readJson(join(runDir, 'auxiliary', auxId, 'attempts', String(generation), 'attempt.json'), null)
  if (!canonicalTimes || !activeValid || !usageValid) throw fail(
    'AUXILIARY_RESULT_INVALID', 'timestamps, active time, usage, and null provenance must be valid')
  if (!reservation?.deadline || (finished > Date.parse(reservation.deadline)
      && result.outcome !== 'budget_exhausted' && !cancellation)) {
    throw fail('AUXILIARY_BUDGET_EXCEEDED', 'result exceeds its reserved attempt deadline')
  }
  if (result.scenario_id !== undefined || (manifest.subtype === 'diagnosis' && result.outcome === 'passed')) {
    throw fail('AUXILIARY_RESULT_INVALID', 'auxiliary result cannot masquerade as planned coverage')
  }
  if (result.outcome === 'passed' && result.evidence_refs.length === 0) {
    throw fail('AUXILIARY_EVIDENCE_INVALID', 'a passed readiness or reprobe needs evidence')
  }
  assertPassedAuthority(manifest, result)
  await confinedEvidence(runDir, auxId, generation, result.evidence_refs)
  const projected = projectBehavioralCandidates(result, {
    runId: manifest.run_id, unitKind: 'auxiliary', unitId: auxId, generation,
    sourceFingerprint: manifest.source_fingerprint, scope: manifest.scope,
    evidencePrefix: `auxiliary/${auxId}/attempts/${generation}/`,
  })
  await confinedEvidence(runDir, auxId, generation,
    projected.behavioral_candidates?.flatMap((candidate) => candidate.evidence_refs) ?? [])
  await validateExplorationTerminalResult(runDir, manifest, projected)
  return projected
}
async function exactDispatch(runDir, auxId, generation) {
  const records = await readStageDispatches(runDir, 'execution')
  const record = records.find((entry) => entry.unit_kind === 'auxiliary'
    && entry.unit_id === auxId && entry.generation === generation)
  if (!record) throw fail('AUXILIARY_IDENTITY_UNKNOWN', 'dispatch identity is absent')
  const attempt = await readJson(join(runDir, 'auxiliary', auxId, 'attempts',
    String(generation), 'attempt.json'), null)
  const missingLease = Object.entries(attempt?.lease_requirements ?? {})
    .find(([key, value]) => record.lease_binding?.[key] !== value)
  if (missingLease) throw fail('AUXILIARY_LEASE_AUTHORITY_MISSING', missingLease[0])
  if (Object.keys(attempt?.lease_requirements ?? {}).length > 0) {
    await readRuntimeBinding({ runDir, identity: record.dispatch_identity }).catch(() => {
      throw fail('AUXILIARY_LEASE_AUTHORITY_MISSING', 'runtime binding is absent')
    })
  }
  return { ...record, actor: attempt?.actor ?? null }
}
async function publishScreenshots({ runDir, auxId, sessionOwnerDir }) {
  if (!sessionOwnerDir) return { copied: 0, basenames: [] }
  return copyStagedScreenshots(screenshotHopPaths({
    sessionOwnerDir, runDir, kind: 'auxiliary', unitId: auxId,
  }))
}
async function appendTerminalEventOnce(runDir, result, commitClaim) {
  const events = await import('../unit-commit/eventsLogger.mjs').then((module) => module.readEvents(runDir))
  const exists = events.some((event) => event.kind === 'object_end'
    && event.unit_kind === 'auxiliary' && event.object_name === result.aux_id
    && event.attempt === result.generation)
  if (exists) return
  await appendObjectEndEvent(runDir, {
    stage: 'execution', attempt: result.generation, object_name: result.aux_id,
    status: result.outcome, timestamp: result.finished_at, unitKind: 'auxiliary',
  }, { commitClaim })
}
async function publishUsage(runDir, auxId, result) {
  const usage = result.usage === null
    ? { duration_ms: null, duration_provenance: result.active_seconds_provenance,
      usage_provenance: result.usage_provenance }
    : { ...result.usage, duration_ms: result.active_seconds === null
      ? null : result.active_seconds * 1000,
    ...(result.active_seconds === null
      ? { duration_provenance: result.active_seconds_provenance } : {}) }
  await writeFileAtomic(join(runDir, 'auxiliary', auxId, 'usage.json'), canonicalLeanJson(usage))
  await collectAuxiliaryUsage(runDir, result)
  const aggregate = await aggregateRunUsage({ runDir })
  await writeFileAtomic(join(runDir, 'run_usage.json'), canonicalLeanJson(aggregate.canonical))
}
async function publishReprobeResolution(runDir, result, authority, commitClaim) {
  if (!authority || result.outcome !== 'passed') return
  const events = await readControllerEvents(runDir)
  if (events.some((event) => ['blocker_resolved', 'reprobe_superseded'].includes(event.type)
    && event.aux_id === result.aux_id && event.generation === result.generation)) return
  const common = { blocker_id: authority.request.blocker_id,
    request_id: authority.request.request_id, scope: authority.request.scope,
    reset_epoch: authority.request.reset_epoch, aux_id: result.aux_id,
    generation: result.generation, evidence_refs: result.evidence_refs }
  const publication = authority.superseded
    ? { type: 'reprobe_superseded', ...common, successful: false, credit: false,
      reason: 'newer_request_exists' }
    : { type: 'blocker_resolved', ...common, successful: true }
  await appendControllerEvent(runDir, publication, { commitClaim })
}
export async function commitAuxiliaryResult({ runDir, auxId, generation, resultFile, sessionOwnerDir, publishDisposition, _afterTerminalReceipt }) {
  let manifest; try { manifest = await assertKnownAuxiliary(runDir, auxId) } catch (error) {
    manifest = await readSettledExplorationManifest(runDir, auxId, generation); if (!manifest) throw error }
  return withCommitLock(runDir, async (commitClaim) => {
    const canonical = join(runDir, 'auxiliary', auxId, 'result.json'), existing = await readJson(canonical, null)
    await assertAttemptOwnsLatestStart({ runDir, kind: 'object', unitId: auxId, attempt: generation })
    const candidate = existing?.generation === generation ? existing : JSON.parse(await readFile(resultFile, 'utf8'))
    const cancellation = manifest.subtype === 'exploration' ? await readExplorationCancellationAuthority(runDir, candidate) : null
    if (manifest.subtype === 'exploration' && candidate.outcome === 'cancelled' && !cancellation) {
      throw fail('EXPLORATION_TERMINATION_AUTHORITY_INVALID', 'exact confirmed termination is required') }
    if (cancellation) await terminateInFlightActionPermit({ runDir, auxId, generation, result: candidate, commitClaim })
    const result = await validateResult(runDir, manifest, candidate, auxId, generation, cancellation)
    const authority = manifest.subtype === 'reprobe' ? reprobeRequestAuthority(manifest, await readControllerEvents(runDir)) : null,
      receiptPath = join(runDir, 'auxiliary', auxId, 'attempts', String(generation), 'terminal_actor_receipt.json')
    const existingReceipt = await readJson(receiptPath, null)
    if (existingReceipt) {
      const identityMatches = existingReceipt.schema_version === 'qbt-auxiliary-terminal-receipt/v1' && existingReceipt.aux_id === auxId
        && existingReceipt.generation === generation && existingReceipt.outcome === result.outcome
      const behavioral = result.behavioral_candidates !== undefined
      const digest = existingReceipt.canonical_result_sha256
      if (!identityMatches || (digest === undefined && behavioral) || (digest !== undefined && digest !== canonicalResultSha256(result))) {
        throw fail('AUXILIARY_TERMINAL_RECEIPT_MISMATCH', 'canonical result differs from terminal receipt')
      }
      if (manifest.subtype === 'exploration') {
        const recovered = await readSettledExplorationManifest(runDir, auxId, generation, result, existingReceipt)
        if (!recovered) throw fail('AUXILIARY_TERMINAL_RECEIPT_MISMATCH', 'exploration commit authority differs from terminal receipt'); await assertExistingTerminalPublications(runDir, result, existingReceipt) }
      await publishAuxiliaryEffect(runDir, manifest, result, commitClaim)
      await publishReprobeResolution(runDir, result, authority, commitClaim)
      await finalizeExplorationTerminal({ runDir, manifest, result, terminalReceipt: existingReceipt, commitClaim, publishDisposition })
      return { status: 'already_committed', aux_id: auxId, generation }
    }
    const dispatch = await exactDispatch(runDir, auxId, generation), owner = dispatch.session_owner_dir ?? sessionOwnerDir
    if (manifest.subtype === 'exploration') await assertFreshTerminalPublications(runDir, result)
    if (!existing) await writeFileAtomic(canonical, canonicalLeanJson(result))
    const screenshots = await publishScreenshots({ runDir, auxId, sessionOwnerDir: owner })
    await appendTerminalEventOnce(runDir, result, commitClaim)
    await publishUsage(runDir, auxId, result)
    const screenshotReceipts = await screenshotPublicationReceipts(runDir, auxId, screenshots.basenames)
    const terminalReceipt = { schema_version: 'qbt-auxiliary-terminal-receipt/v1', aux_id: auxId, generation, outcome: result.outcome, finished_at: result.finished_at, canonical_result_sha256: canonicalResultSha256(result),
      dispatch_identity: dispatch.dispatch_identity, actor: dispatch.actor ?? null,
      screenshot_basenames: screenshots.basenames, screenshots: screenshotReceipts }
    if (manifest.subtype === 'exploration') await assertExistingTerminalPublications(runDir, result, terminalReceipt)
    await writeFileAtomic(receiptPath, canonicalLeanJson(terminalReceipt))
    await _afterTerminalReceipt?.(terminalReceipt)
    await publishAuxiliaryEffect(runDir, manifest, result, commitClaim)
    await publishReprobeResolution(runDir, result, authority, commitClaim)
    await finalizeExplorationTerminal({ runDir, manifest, result, terminalReceipt, commitClaim, publishDisposition })
    return { status: 'committed', aux_id: auxId, generation, outcome: result.outcome }
  })
}

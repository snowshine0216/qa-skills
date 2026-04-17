/**
 * phase5b evaluator — checkpoint refactor.
 *
 * Reads `context/checkpoint_audit_<id>.md` and `context/checkpoint_delta_<id>.md`.
 * Structural checks:
 *   1. Both artifacts exist with a recognised verdict in the delta.
 *   2. Audit covers Checkpoints 1 through 11 — these are the "always required"
 *      shipment-readiness checkpoints in the prompt template. Missing
 *      checkpoints downstream produce a plan that ships unverified risk.
 *   3. Audit has a Blocking Checkpoints section with explicit gating language
 *      OR an explicit "no blocking checkpoints" call-out.
 */
import { contextPath, readTextIfExists, relativeTo } from './shared/readArtifact.mjs'
import { extractSection, extractVerdict } from './shared/verdict.mjs'

const REQUIRED_CHECKPOINTS = Array.from({ length: 11 }, (_, i) => `Checkpoint ${i + 1}`)
const VERDICT_HEADINGS = ['## Final Disposition', '## Verdict After Refactor', '## Verdict']

function findMissingCheckpoints(content) {
  return REQUIRED_CHECKPOINTS.filter((cp) => !content.includes(cp))
}

function countAddressedCheckpoints(content) {
  return REQUIRED_CHECKPOINTS.length - findMissingCheckpoints(content).length
}

function hasBlockingDecision(deltaContent, auditContent) {
  if (!deltaContent && !auditContent) return false
  const blockingDelta = Boolean(extractSection(deltaContent || '', '## Blocking Checkpoint Resolution'))
  const blockingAudit = Boolean(extractSection(auditContent || '', '## Blocking Checkpoints'))
  const explicitNone = /\bno\s+blocking\s+checkpoint/i.test(`${deltaContent || ''}\n${auditContent || ''}`)
  return blockingDelta || blockingAudit || explicitNone
}

export async function evaluate({ runDir, featureId }) {
  const auditPath = contextPath(runDir, `checkpoint_audit_${featureId}.md`)
  const deltaPath = contextPath(runDir, `checkpoint_delta_${featureId}.md`)
  const [auditContent, deltaContent] = await Promise.all([
    readTextIfExists(auditPath),
    readTextIfExists(deltaPath),
  ])

  const validators = []
  const artifact_paths = []
  let verdict = ''
  let addressedCheckpoints = 0
  let missingCheckpoints = []

  if (!auditContent) {
    validators.push({ name: 'checkpoint_audit_present', ok: false, failures: [`Missing: ${relativeTo(runDir, auditPath)}`] })
  } else {
    validators.push({ name: 'checkpoint_audit_present', ok: true, failures: [] })
    addressedCheckpoints = countAddressedCheckpoints(auditContent)
    missingCheckpoints = findMissingCheckpoints(auditContent)
    validators.push({
      name: 'all_required_checkpoints_addressed',
      ok: missingCheckpoints.length === 0,
      failures: missingCheckpoints.length > 0 ? [`Missing checkpoints: ${missingCheckpoints.join(', ')}`] : [],
    })
    artifact_paths.push(relativeTo(runDir, auditPath))
  }

  if (!deltaContent) {
    validators.push({ name: 'checkpoint_delta_present', ok: false, failures: [`Missing: ${relativeTo(runDir, deltaPath)}`] })
  } else {
    validators.push({ name: 'checkpoint_delta_present', ok: true, failures: [] })
    verdict = extractVerdict(deltaContent, VERDICT_HEADINGS)
    validators.push({
      name: 'verdict_present',
      ok: Boolean(verdict),
      failures: verdict ? [] : [`No recognised verdict under ${VERDICT_HEADINGS.join(' / ')}`],
    })
    artifact_paths.push(relativeTo(runDir, deltaPath))
  }

  validators.push({
    name: 'blocking_decision_documented',
    ok: hasBlockingDecision(deltaContent, auditContent),
    failures: hasBlockingDecision(deltaContent, auditContent) ? [] : ['No blocking-checkpoint decision found in audit or delta'],
  })

  const missing = !auditContent || !deltaContent

  return {
    phase: 'phase5b',
    missing,
    quantitative: {
      verdict: verdict || null,
      checkpoints_addressed: addressedCheckpoints,
      required_checkpoints_total: REQUIRED_CHECKPOINTS.length,
      missing_checkpoints: missingCheckpoints,
      audit_byte_size: auditContent ? auditContent.length : 0,
      delta_byte_size: deltaContent ? deltaContent.length : 0,
    },
    validators,
    artifact_paths,
    notes: missing ? ['phase 5b artifacts incomplete — fixture may be from earlier phase'] : [],
  }
}

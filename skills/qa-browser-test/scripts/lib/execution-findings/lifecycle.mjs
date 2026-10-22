import { preserveDomainMetadata } from './domainMetadata.mjs'
import { contextFingerprints } from './context.mjs'
import { canonicalRecordReferences, findingRecordId } from './recordIdentity.mjs'
import { findingIdentity, identifyAffectedCases, unitFingerprint } from './unitIdentity.mjs'
import { CATEGORY_DIRS, mergeFinding } from './model.mjs'
import { readExecutionFindings, writeRecord, assertReadableFindingCategories } from './storage.mjs'
import { redactValue, runtimeSecrets } from './redaction.mjs'
import { validateFinding, validateTransformedFinding, confinedPath } from './validation.mjs'
import { clearCaptureFailure, pauseCapture } from './failures.mjs'
import { withNamedRunLock } from '../unit-commit/commitLock.mjs'

async function captureLocked({ runDir, finding, now, secrets, runId }) {
  const index = readExecutionFindings(runDir)
  const redacted = preserveDomainMetadata(finding, redactValue(finding, secrets))
  const safeFinding = { ...redacted, context: { ...redacted.context, ...(runId ? { run_id: runId } : {}) }, ...findingIdentity(finding), context_fingerprints: contextFingerprints(finding), ...canonicalRecordReferences(finding, redacted, index.records), affected_cases: identifyAffectedCases(finding.affected_cases, redacted.affected_cases) }
  validateTransformedFinding(runDir, safeFinding)
  const id = findingRecordId(safeFinding, index.records)
  assertReadableFindingCategories(index, safeFinding.category)
  const previous = index.records.find((record) => record.record_id === id)
  if (previous && previous.category !== safeFinding.category) throw new Error('INVALID_FINDING')
  const repeated = previous?.history.some((row) => row.observation_fingerprint
    ? row.observation_fingerprint === safeFinding.observation_fingerprint : row.observation_id === safeFinding.observation_id)
  const record = repeated ? previous : mergeFinding(previous, { ...safeFinding, record_id: id }, now)
  const stored = { ...record, record_path: `execution-findings/${CATEGORY_DIRS[record.category]}/${id}.md` }
  validateTransformedFinding(runDir, stored)
  await writeRecord(runDir, stored)
  await clearCaptureFailure(runDir, finding.context?.unit_id, safeFinding.observation_fingerprint)
  return { stored: true, record_id: id, record_path: stored.record_path, readiness: stored.readiness }
}
export async function captureExecutionFinding({ runDir, finding, secrets = runtimeSecrets({ runDir }), now = new Date().toISOString(), onFailure }) {
  const runId = validateFinding(runDir, finding)
  const boundFinding = { ...finding, context: { ...finding.context, ...(runId ? { run_id: runId } : {}) } }
  confinedPath(runDir, 'execution-findings')
  confinedPath(runDir, '.execution-findings.lock')
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await withNamedRunLock(runDir, '.execution-findings.lock', () => captureLocked({ runDir, finding: boundFinding, now, secrets, runId }),
        { timeoutMs: 1500, preserveLiveOwner: true })
    } catch (error) {
      if (error.message === 'INVALID_FINDING' || error.message === 'FINDING_REFERENCE') throw error
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
  return pauseCapture({ runDir, category: finding.category, unitId: redactValue(finding.context?.unit_id, secrets),
    unitIdentity: unitFingerprint(finding.context?.unit_id), observationIdentity: findingIdentity(finding).observation_fingerprint, onFailure, now })
}

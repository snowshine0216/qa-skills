import { join } from 'node:path'
import { sha256Bytes } from '../../../../../../lib/canonical-json.mjs'
import { writeJson } from './behavioralTriageReviewFixtures.mjs'

const digestJson = (value) => sha256Bytes(`${JSON.stringify(value)}\n`)
const identity = (finding, overrides = {}) => ({
  finding_fingerprint: finding.fingerprint,
  run_id: finding.sources[0].execution.run_id,
  scope: finding.scope,
  oracle_source_ref: finding.oracle.source_ref,
  ...overrides,
})

export function writeConfirmationEvidence(root, finding, { prefix = 'clean-baseline',
  identityOverrides = {} } = {}) {
  const receiptRef = `control/behavioral-evidence/${prefix}-receipt.json`
  const baselineRef = `control/behavioral-evidence/${prefix}-baseline.json`
  const reproductionRef = `control/behavioral-evidence/${prefix}-reproduction.json`
  const boundIdentity = identity(finding, identityOverrides)
  const baselineRecord = { schema_version: 'qbt-behavioral-clean-baseline-evidence/v1',
    sequence: 1, ...boundIdentity, reset_recipe: 'Reset fixture and reload the saved selector',
    observed_starting_state: 'The saved selector is present before reproduction' }
  const reproductionRecord = { schema_version: 'qbt-behavioral-reproduction-evidence/v1',
    sequence: 2, ...boundIdentity, reproduced: true,
    expected_behavior: finding.expected_behavior, observed_behavior: finding.observed_behavior,
    reproduction_steps: finding.reproduction_steps }
  writeJson(join(root, baselineRef), baselineRecord)
  writeJson(join(root, reproductionRef), reproductionRecord)
  const receipt = { schema_version: 'qbt-behavioral-clean-baseline-confirmation/v1',
    ...boundIdentity,
    baseline: { evidence_ref: baselineRef, evidence_sha256: digestJson(baselineRecord) },
    reproduction: { evidence_ref: reproductionRef,
      evidence_sha256: digestJson(reproductionRecord) } }
  writeJson(join(root, receiptRef), receipt)
  return { receiptRef, baselineRef, reproductionRef, receipt, baselineRecord,
    reproductionRecord, sourceSha256: digestJson(receipt),
    evidenceRefs: [receiptRef, baselineRef, reproductionRef] }
}

export const confirmationDecision = (finding, evidence) => ({
  schema_version: 'qbt-behavioral-disposition/v1', fingerprint: finding.fingerprint,
  state: 'confirmed', authored_by: 'parent', reproduced: true,
  source_ref: evidence.receiptRef, source_sha256: evidence.sourceSha256,
  evidence_refs: evidence.evidenceRefs,
})

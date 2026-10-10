import { capturedIssue } from './enhancement-preflight.mjs'
import { decideIntakeMode, validateCapturedEvidenceLocators } from '../intake/mode-routing.mjs'
import { join } from 'node:path'

export function readIntakeMode({ analysisDir, root, readJson, assertLocalEvidence, stable }) {
  const decision = readJson(join(analysisDir, 'intake-decision.json'), 'intake decision')
  const evidenceValidation = validateCapturedEvidenceLocators({ signals: decision?.evidence })
  if (!evidenceValidation.valid) throw new Error(`intake evidence is invalid:\n- ${evidenceValidation.errors.join('\n- ')}`)
  const recomputed = decideIntakeMode({ signals: decision?.evidence, issue: capturedIssue(analysisDir) })
  const identityRequired = recomputed.issueIdentity?.customerIssueKind === 'enhancement' || decision?.issueIdentity
  if (identityRequired && stable(decision?.issueIdentity ?? null) !== stable(recomputed.issueIdentity ?? null)) {
    throw new Error('intake identity must match the captured Jira issue and supplied Scope Verdict')
  }
  if (decision?.mode !== recomputed.mode
    || decision?.rationale !== recomputed.rationale
    || JSON.stringify(decision?.ambiguity) !== JSON.stringify(recomputed.ambiguity)) {
    throw new Error('intake decision must exactly match deterministic routing evidence, rationale, and ambiguity')
  }
  assertLocalEvidence({ root, locators: Object.values(decision.evidence ?? {}).flat(), label: 'intake evidence' })
  return decision.mode
}


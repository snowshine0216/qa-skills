// Identity extraction helpers for phase5aReviewSeed.mjs — keeps the public
// seed module under the 200-line quality gate.
import { CANONICAL_TOP_LAYERS } from '../layeringContracts/canonicalLayeringConstants.mjs'
import { COVERAGE_COMPLETENESS_LENSES } from '../coveragePreservation/coverageCompletenessLenses.mjs'
import { parseDraftScenarioEntries } from '../promptDrafting/draftScenarioEntries.mjs'
import { PHASE5A_UNRESOLVED_SENTINEL } from './phase5aReviewSeedConstants.mjs'

const headingSections = (content) => {
  const matches = String(content || '').match(/^##\s+.+$/gm) || []
  return matches.map((heading) => heading.trim())
}

export const artifactSectionIdentities = (contextArtifacts) => {
  const rows = []
  for (const artifact of contextArtifacts || []) {
    const relPath = String(artifact.relPath || '').trim()
    if (!relPath) continue
    const sections = headingSections(artifact.content)
    if (sections.length === 0) {
      rows.push({
        artifactPath: relPath,
        artifactSection: '(document)',
        key: `${relPath}::(document)`,
        disposition: PHASE5A_UNRESOLVED_SENTINEL,
        mappedPlanSection: PHASE5A_UNRESOLVED_SENTINEL,
        checkpoint: PHASE5A_UNRESOLVED_SENTINEL,
        notes: PHASE5A_UNRESOLVED_SENTINEL,
      })
      continue
    }
    for (const section of sections) {
      rows.push({
        artifactPath: relPath,
        artifactSection: section,
        key: `${relPath}::${section}`,
        disposition: PHASE5A_UNRESOLVED_SENTINEL,
        mappedPlanSection: PHASE5A_UNRESOLVED_SENTINEL,
        checkpoint: PHASE5A_UNRESOLVED_SENTINEL,
        notes: PHASE5A_UNRESOLVED_SENTINEL,
      })
    }
  }
  return rows
}

export const scenarioIdentities = (priorDraftMarkdown) => (
  parseDraftScenarioEntries(priorDraftMarkdown).map((entry) => ({
    renderedPlanPath: entry.path,
    key: `scenario:${entry.path}`,
    priorRoundStatus: 'present',
    currentRoundStatus: PHASE5A_UNRESOLVED_SENTINEL,
    evidenceSource: PHASE5A_UNRESOLVED_SENTINEL,
    disposition: PHASE5A_UNRESOLVED_SENTINEL,
    reason: PHASE5A_UNRESOLVED_SENTINEL,
  }))
)

export const checklistIdentities = () => CANONICAL_TOP_LAYERS.map((section) => ({
  section,
  key: `checklist:${section}`,
  checkpoint: PHASE5A_UNRESOLVED_SENTINEL,
  status: PHASE5A_UNRESOLVED_SENTINEL,
  evidence: PHASE5A_UNRESOLVED_SENTINEL,
  requiredAction: PHASE5A_UNRESOLVED_SENTINEL,
}))

export const acIdentities = (acceptanceCriteria) => (acceptanceCriteria || []).map((row) => ({
  acId: String(row.acId || '').trim(),
  acText: String(row.acText || '').trim(),
  key: `ac:${String(row.acId || '').trim()}`,
  disposition: PHASE5A_UNRESOLVED_SENTINEL,
  mappedScenarioTitles: PHASE5A_UNRESOLVED_SENTINEL,
}))

export const lensIdentities = () => COVERAGE_COMPLETENESS_LENSES.map((lens) => ({
  lensId: lens.id,
  lensName: lens.name,
  key: `lens:${lens.id}`,
  applicable: PHASE5A_UNRESOLVED_SENTINEL,
  evidence: PHASE5A_UNRESOLVED_SENTINEL,
  gapSummary: PHASE5A_UNRESOLVED_SENTINEL,
  status: PHASE5A_UNRESOLVED_SENTINEL,
}))

export const riskIdentities = (riskVectors) => (riskVectors || []).map((row) => ({
  riskId: String(row.riskId || '').trim(),
  priority: String(row.priority || '').trim(),
  key: `risk:${String(row.riskId || '').trim()}`,
  scenarioTitles: PHASE5A_UNRESOLVED_SENTINEL,
  coverage: PHASE5A_UNRESOLVED_SENTINEL,
  route: PHASE5A_UNRESOLVED_SENTINEL,
  disposition: PHASE5A_UNRESOLVED_SENTINEL,
}))

export const orderedIdentitiesFrom = (identities) => [
  ...identities.artifactSections.map((row) => ({ kind: 'artifact_section', key: row.key })),
  ...identities.scenarios.map((row) => ({ kind: 'scenario', key: row.key })),
  ...identities.checklistSections.map((row) => ({ kind: 'checklist_section', key: row.key })),
  ...identities.acceptanceCriteria.map((row) => ({ kind: 'acceptance_criterion', key: row.key })),
  ...identities.lenses.map((row) => ({ kind: 'lens', key: row.key })),
  ...identities.risks.map((row) => ({ kind: 'risk', key: row.key })),
]

// Pure Phase 5a review-seed contracts: mechanical identity worklists only.
// Semantic judgments stay as PHASE5A_UNRESOLVED_SENTINEL until the reviewer
// hydrates ordinary review notes. No I/O here.
import { createHash } from 'node:crypto'
import {
  PHASE5A_REVIEW_SEED_SCHEMA_VERSION,
  PHASE5A_UNRESOLVED_SENTINEL,
  PHASE5A_SEED_DIGEST_PREFIX,
} from './phase5aReviewSeedConstants.mjs'
import {
  artifactSectionIdentities,
  scenarioIdentities,
  checklistIdentities,
  acIdentities,
  lensIdentities,
  riskIdentities,
  orderedIdentitiesFrom,
} from './phase5aReviewSeedIdentities.mjs'

export {
  PHASE5A_REVIEW_SEED_SCHEMA_VERSION,
  PHASE5A_UNRESOLVED_SENTINEL,
  PHASE5A_SEED_DIGEST_PREFIX,
}

const sha256Text = (value) => createHash('sha256').update(String(value), 'utf8').digest('hex')
const escapeCell = (value) => String(value ?? '').replace(/\|/g, '\\|')

export function buildPhase5aSeedModel(inputs = {}) {
  const identities = {
    artifactSections: artifactSectionIdentities(inputs.contextArtifacts),
    scenarios: scenarioIdentities(inputs.priorDraftMarkdown),
    checklistSections: checklistIdentities(),
    acceptanceCriteria: acIdentities(inputs.acceptanceCriteria),
    lenses: lensIdentities(),
    risks: riskIdentities(inputs.riskVectors),
  }
  return {
    schemaVersion: PHASE5A_REVIEW_SEED_SCHEMA_VERSION,
    unresolvedSentinel: PHASE5A_UNRESOLVED_SENTINEL,
    identities,
    orderedIdentities: orderedIdentitiesFrom(identities),
  }
}

const table = (headers, rows) => {
  const header = `| ${headers.join(' | ')} |`
  const separator = `| ${headers.map(() => '---').join(' | ')} |`
  return [header, separator, ...rows].join('\n')
}

const renderInventory = (artifactSections) => {
  const lines = ['## Artifact Inventory', '']
  let currentPath = null
  for (const row of artifactSections) {
    if (row.artifactPath !== currentPath) {
      lines.push(`- ${row.artifactPath}`)
      currentPath = row.artifactPath
    }
    if (row.artifactSection !== '(document)') lines.push(`  - ${row.artifactSection}`)
  }
  return lines.join('\n')
}

const buildSeedTableRows = (identities, s) => ({
  context: identities.artifactSections.map((row) => (
    `| ${escapeCell(row.artifactPath)} | ${escapeCell(row.artifactSection)} | ${s} | ${s} | ${s} | ${s} |`
  )),
  preservation: identities.scenarios.map((row) => (
    `| ${escapeCell(row.renderedPlanPath)} | present | ${s} | ${s} | ${s} | ${s} |`
  )),
  checklist: identities.checklistSections.map((row) => (
    `| ${escapeCell(row.section)} | ${s} | ${s} | ${s} | ${s} |`
  )),
  ac: identities.acceptanceCriteria.map((row) => (
    `| ${escapeCell(row.acId)} | ${escapeCell(row.acText)} | ${s} | ${s} |`
  )),
  lenses: identities.lenses.map((row) => (
    `| ${escapeCell(row.lensId)} | ${escapeCell(row.lensName)} | ${s} | ${s} | ${s} | ${s} |`
  )),
  risks: identities.risks.map((row) => (
    `| ${escapeCell(row.riskId)} | ${escapeCell(row.priority)} | ${s} | ${s} | ${s} | ${s} |`
  )),
})

const assembleSeedMarkdown = (identities, rows) => [
  '<!-- QPO_PHASE5A_REVIEW_SEED: orchestrator-owned immutable template; do not edit -->',
  '',
  renderInventory(identities.artifactSections),
  '',
  '## Context Artifact Coverage Audit',
  table(
    ['artifact_path', 'artifact_section', 'disposition', 'mapped_plan_section', 'checkpoint', 'notes'],
    rows.context,
  ),
  '',
  '## Coverage Preservation Audit',
  table(
    ['rendered_plan_path', 'prior_round_status', 'current_round_status', 'evidence_source', 'disposition', 'reason'],
    rows.preservation,
  ),
  '',
  '## Section Review Checklist',
  table(['section', 'checkpoint', 'status', 'evidence', 'required_action'], rows.checklist),
  '',
  '## Acceptance Criteria Coverage Audit',
  table(['ac_id', 'ac_text', 'disposition', 'mapped_scenario_titles'], rows.ac),
  '',
  '## Coverage Completeness Lens Audit',
  table(['lens_id', 'lens_name', 'applicable', 'evidence', 'gap_summary', 'status'], rows.lenses),
  '',
  '## Risk Traceability Audit',
  table(['risk_id', 'priority', 'scenario_titles', 'coverage', 'route', 'disposition'], rows.risks),
  '',
].join('\n')

export function renderPhase5aSeed(model) {
  const s = PHASE5A_UNRESOLVED_SENTINEL
  const { identities } = model
  return assembleSeedMarkdown(identities, buildSeedTableRows(identities, s))
}

export function buildPhase5aSeedManifest({ model, inputHashes, generatorDigest }) {
  const payload = {
    schema_version: PHASE5A_REVIEW_SEED_SCHEMA_VERSION,
    ordered_identities: model.orderedIdentities,
    input_hashes: inputHashes,
    generator_digest: generatorDigest,
  }
  return {
    schema_version: PHASE5A_REVIEW_SEED_SCHEMA_VERSION,
    ordered_identities: model.orderedIdentities,
    input_hashes: { ...inputHashes },
    generator_digest: generatorDigest,
    unresolved_sentinel: PHASE5A_UNRESOLVED_SENTINEL,
    seed_digest: sha256Text(JSON.stringify(payload)),
  }
}

export function formatPhase5aSeedManifest(manifest) {
  return `${JSON.stringify(manifest, null, 2)}\n`
}

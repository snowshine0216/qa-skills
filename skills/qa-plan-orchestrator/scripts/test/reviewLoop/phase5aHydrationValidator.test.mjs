import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { CANONICAL_TOP_LAYERS } from '../../lib/layeringContracts/canonicalLayeringConstants.mjs'
import { COVERAGE_COMPLETENESS_LENSES } from '../../lib/coveragePreservation/coverageCompletenessLenses.mjs'
import { CONTEXT_COVERAGE_DISPOSITIONS } from '../../lib/context/contextCoverageAuditContract.mjs'
import {
  COVERAGE_PRESERVATION_CURRENT_STATUSES,
  COVERAGE_PRESERVATION_DISPOSITIONS,
} from '../../lib/coveragePreservation/coveragePreservationContract.mjs'
import { AC_COVERAGE_DISPOSITIONS } from '../../lib/reviewContracts/acceptanceCriteriaAuditContract.mjs'
import { SECTION_CHECKLIST_STATUSES } from '../../lib/reviewContracts/sectionReviewChecklistContract.mjs'
import {
  COVERAGE_LENS_ALLOWED_APPLICABLE,
  COVERAGE_LENS_ALLOWED_STATUS,
} from '../../lib/coveragePreservation/coverageCompletenessLenses.mjs'
import {
  RISK_AUDIT_COVERAGES,
  RISK_AUDIT_DISPOSITIONS,
} from '../../lib/postValidate/riskTraceabilityGate.mjs'
import {
  PHASE5A_SEED_DIGEST_PREFIX,
  PHASE5A_UNRESOLVED_SENTINEL,
  buildPhase5aSeedManifest,
  buildPhase5aSeedModel,
} from '../../lib/reviewLoop/phase5aReviewSeed.mjs'
import { validatePhase5aHydration } from '../../lib/reviewLoop/phase5aHydrationValidator.mjs'

const sha256 = (value) => createHash('sha256').update(value, 'utf8').digest('hex')

const fixture = () => {
  const inputs = {
    contextArtifacts: [
      {
        relPath: 'context/coverage_ledger_BCIN-8194.md',
        content: '## Feature Summary\nSummary.\n\n## Source Inventory\nSources.\n',
      },
      { relPath: 'context/jira_issue_BCIN-8194.md', content: '# Jira\nBody.\n' },
    ],
    priorDraftMarkdown: [
      '- EndToEnd',
      '  - Flow',
      '    * <P1> Happy path',
      '      - Open',
      '        - Opens',
    ].join('\n'),
    acceptanceCriteria: [{ acId: 'AC1', acText: 'Happy path works' }],
    riskVectors: [{ riskId: 'RISK-001', priority: 'P0' }],
  }
  const model = buildPhase5aSeedModel(inputs)
  const inputHashes = {
    prior_draft: sha256(inputs.priorDraftMarkdown),
    context_artifacts: sha256(JSON.stringify(inputs.contextArtifacts)),
    acceptance_criteria: sha256(JSON.stringify(inputs.acceptanceCriteria)),
    risk_vectors: sha256(JSON.stringify(inputs.riskVectors)),
  }
  const manifest = buildPhase5aSeedManifest({
    model,
    inputHashes,
    generatorDigest: sha256('phase5a-review-seed-generator'),
  })
  return { model, manifest, inputHashes }
}

const digestComment = (digest) => `<!-- ${PHASE5A_SEED_DIGEST_PREFIX}:${digest} -->`

const hydrateFully = (manifest) => {
  const contextRows = [
    '| context/coverage_ledger_BCIN-8194.md | ## Feature Summary | consumed | EndToEnd | traced | Concrete mapping notes |',
    '| context/coverage_ledger_BCIN-8194.md | ## Source Inventory | referenced | EndToEnd | traced | Concrete reference notes |',
    '| context/jira_issue_BCIN-8194.md | (document) | excluded | — | n/a | Explicitly excluded by design |',
  ]
  const preservationRows = [
    '| EndToEnd > Flow > Happy path | present | preserved | draft comparison | pass | Scenario retained with same behavior |',
  ]
  const checklistRows = CANONICAL_TOP_LAYERS.map((section) => (
    `| ${section} | Checkpoint 1 | pass | context/coverage_ledger_BCIN-8194.md | none |`
  ))
  const lensRows = COVERAGE_COMPLETENESS_LENSES.map((lens) => (
    `| ${lens.id} | ${lens.name} | yes | design §3 | none | pass |`
  ))
  return [
    digestComment(manifest.seed_digest),
    '',
    '## Artifact Inventory',
    '- context/coverage_ledger_BCIN-8194.md',
    '  - ## Feature Summary',
    '  - ## Source Inventory',
    '- context/jira_issue_BCIN-8194.md',
    '',
    '## Context Artifact Coverage Audit',
    '| artifact_path | artifact_section | disposition | mapped_plan_section | checkpoint | notes |',
    '| --- | --- | --- | --- | --- | --- |',
    ...contextRows,
    '',
    '## Coverage Preservation Audit',
    '| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |',
    '| --- | --- | --- | --- | --- | --- |',
    ...preservationRows,
    '',
    '## Section Review Checklist',
    '| section | checkpoint | status | evidence | required_action |',
    '| --- | --- | --- | --- | --- |',
    ...checklistRows,
    '',
    '## Acceptance Criteria Coverage Audit',
    '| ac_id | ac_text | disposition | mapped_scenario_titles |',
    '| --- | --- | --- | --- |',
    '| AC1 | Happy path works | mapped | EndToEnd > Flow > Happy path |',
    '',
    '## Coverage Completeness Lens Audit',
    '| lens_id | lens_name | applicable | evidence | gap_summary | status |',
    '| --- | --- | --- | --- | --- | --- |',
    ...lensRows,
    '',
    '## Risk Traceability Audit',
    '| risk_id | priority | scenario_titles | coverage | route | disposition |',
    '| --- | --- | --- | --- | --- | --- |',
    '| RISK-001 | P0 | Happy path | direct | verified workstation route | pass |',
    '',
  ].join('\n')
}

describe('vocabulary pinning', () => {
  it('pins hydration enums to existing exported contracts', () => {
    expect([...CONTEXT_COVERAGE_DISPOSITIONS]).toEqual(['consumed', 'referenced', 'excluded', 'out_of_scope'])
    expect([...COVERAGE_PRESERVATION_CURRENT_STATUSES]).toEqual([
      'preserved', 'clarified', 'split', 'removed', 'deferred', 'out_of_scope',
    ])
    expect([...COVERAGE_PRESERVATION_DISPOSITIONS]).toEqual(['pass', 'rewrite_required'])
    expect([...SECTION_CHECKLIST_STATUSES]).toEqual(['pass', 'fail', 'n/a'])
    expect([...AC_COVERAGE_DISPOSITIONS]).toEqual(['mapped', 'unmapped', 'out_of_scope'])
    expect([...COVERAGE_LENS_ALLOWED_APPLICABLE]).toEqual(['yes', 'no'])
    expect([...COVERAGE_LENS_ALLOWED_STATUS]).toEqual(['pass', 'fail', 'n/a'])
    expect([...RISK_AUDIT_COVERAGES]).toEqual(['direct', 'partial', 'deferred', 'none'])
    expect([...RISK_AUDIT_DISPOSITIONS]).toEqual(['pass', 'rewrite_required', 'deferred', 'out_of_scope'])
  })
})

describe('validatePhase5aHydration', () => {
  it('accepts a fully hydrated notes document without synthesizing semantic credit', () => {
    const { manifest } = fixture()
    const result = validatePhase5aHydration({ notes: hydrateFully(manifest), manifest })
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
    expect(result).not.toHaveProperty('semanticCredit')
    expect(result.preservedScenarioCount).toBeUndefined()
  })

  it('rejects notes that omit the consumed seed digest marker', () => {
    const { manifest } = fixture()
    const notes = hydrateFully(manifest).replace(digestComment(manifest.seed_digest), '')
    const result = validatePhase5aHydration({ notes, manifest })
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /seed digest/i.test(f))).toBe(true)
  })

  it('rejects when the manifest seed digest does not recompute', () => {
    const { manifest } = fixture()
    const broken = { ...manifest, seed_digest: sha256('tampered') }
    const result = validatePhase5aHydration({ notes: hydrateFully(broken), manifest: broken })
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /digest/i.test(f))).toBe(true)
  })

  it('rejects deleting any seeded identity', () => {
    const { manifest } = fixture()
    const notes = hydrateFully(manifest).split('\n')
      .filter((line) => !line.includes('EndToEnd > Flow > Happy path | present | preserved'))
      .join('\n')
    const result = validatePhase5aHydration({ notes, manifest })
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /missing/i.test(f) && /Happy path/.test(f))).toBe(true)
  })

  it('rejects duplicate identity rows', () => {
    const { manifest } = fixture()
    const duplicate = '| EndToEnd > Flow > Happy path | present | clarified | draft | pass | Duplicate row |'
    const notes = hydrateFully(manifest).replace(
      '| EndToEnd > Flow > Happy path | present | preserved | draft comparison | pass | Scenario retained with same behavior |',
      `| EndToEnd > Flow > Happy path | present | preserved | draft comparison | pass | Scenario retained with same behavior |\n${duplicate}`,
    )
    const result = validatePhase5aHydration({ notes, manifest })
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /duplicate/i.test(f))).toBe(true)
  })

  it('rejects unresolved sentinels left in place', () => {
    const { manifest } = fixture()
    const notes = hydrateFully(manifest).replace(
      '| AC1 | Happy path works | mapped | EndToEnd > Flow > Happy path |',
      `| AC1 | Happy path works | ${PHASE5A_UNRESOLVED_SENTINEL} | EndToEnd > Flow > Happy path |`,
    )
    const result = validatePhase5aHydration({ notes, manifest })
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /unresolved|sentinel/i.test(f))).toBe(true)
  })

  it('rejects bad enum values', () => {
    const { manifest } = fixture()
    const notes = hydrateFully(manifest).replace(
      '| context/jira_issue_BCIN-8194.md | (document) | excluded | — | n/a | Explicitly excluded by design |',
      '| context/jira_issue_BCIN-8194.md | (document) | maybe | — | n/a | Explicitly excluded by design |',
    )
    const result = validatePhase5aHydration({ notes, manifest })
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /disposition|enum|invalid/i.test(f))).toBe(true)
  })

  it('rejects punctuation-only substantive text', () => {
    const { manifest } = fixture()
    const notes = hydrateFully(manifest).replace(
      '| context/coverage_ledger_BCIN-8194.md | ## Feature Summary | consumed | EndToEnd | traced | Concrete mapping notes |',
      '| context/coverage_ledger_BCIN-8194.md | ## Feature Summary | consumed | EndToEnd | traced | ---... |',
    )
    const result = validatePhase5aHydration({ notes, manifest })
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /substantive|punctuation|empty/i.test(f))).toBe(true)
  })

  it('rejects missing conditional evidence for consumed rows', () => {
    const { manifest } = fixture()
    const notes = hydrateFully(manifest).replace(
      '| context/coverage_ledger_BCIN-8194.md | ## Feature Summary | consumed | EndToEnd | traced | Concrete mapping notes |',
      '| context/coverage_ledger_BCIN-8194.md | ## Feature Summary | consumed | — | traced | Concrete mapping notes |',
    )
    const result = validatePhase5aHydration({ notes, manifest })
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /mapped plan section|consumed/i.test(f))).toBe(true)
  })

  it('rejects checklist fail without a concrete required action', () => {
    const { manifest } = fixture()
    const notes = hydrateFully(manifest).replace(
      `| EndToEnd | Checkpoint 1 | pass | context/coverage_ledger_BCIN-8194.md | none |`,
      `| EndToEnd | Checkpoint 1 | fail | context/coverage_ledger_BCIN-8194.md | none |`,
    )
    const result = validatePhase5aHydration({ notes, manifest })
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /required action|fail/i.test(f))).toBe(true)
  })

  it('rejects mapped AC rows without a scenario title', () => {
    const { manifest } = fixture()
    const notes = hydrateFully(manifest).replace(
      '| AC1 | Happy path works | mapped | EndToEnd > Flow > Happy path |',
      '| AC1 | Happy path works | mapped | — |',
    )
    const result = validatePhase5aHydration({ notes, manifest })
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /mapped|scenario/i.test(f))).toBe(true)
  })

  it('rejects applicable lens rows without evidence and failed rows without gap summary', () => {
    const { manifest } = fixture()
    const notes = hydrateFully(manifest).replace(
      `| SET_MEMBERSHIP | Set-membership completeness | yes | design §3 | none | pass |`,
      `| SET_MEMBERSHIP | Set-membership completeness | yes | — | — | fail |`,
    )
    const result = validatePhase5aHydration({ notes, manifest })
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /evidence|gap/i.test(f))).toBe(true)
  })
})

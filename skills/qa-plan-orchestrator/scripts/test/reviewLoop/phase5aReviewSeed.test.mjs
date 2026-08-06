import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { CANONICAL_TOP_LAYERS } from '../../lib/layeringContracts/canonicalLayeringConstants.mjs'
import { COVERAGE_COMPLETENESS_LENSES } from '../../lib/coveragePreservation/coverageCompletenessLenses.mjs'
import {
  PHASE5A_REVIEW_SEED_SCHEMA_VERSION,
  PHASE5A_UNRESOLVED_SENTINEL,
  buildPhase5aSeedManifest,
  buildPhase5aSeedModel,
  renderPhase5aSeed,
} from '../../lib/reviewLoop/phase5aReviewSeed.mjs'

const sha256 = (value) => createHash('sha256').update(value, 'utf8').digest('hex')

const fixtureInputs = () => ({
  contextArtifacts: [
    {
      relPath: 'context/coverage_ledger_BCIN-8194.md',
      content: [
        '# Coverage Ledger',
        '',
        '## Feature Summary',
        'Summary text.',
        '',
        '## Acceptance Criteria Traceability',
        '| ac_id | ac_text | source |',
        '| --- | --- | --- |',
        '| AC1 | Copy selectors | explicit |',
      ].join('\n'),
    },
    {
      relPath: 'context/jira_issue_BCIN-8194.md',
      content: '# Jira\n\nPlain body without headings.\n',
    },
    {
      relPath: 'context/notes_BCIN-8194.md',
      content: [
        '# Notes',
        '',
        '## Design Intent',
        'Intent.',
        '',
        '## Open Questions',
        'Questions.',
      ].join('\n'),
    },
  ],
  priorDraftMarkdown: [
    '# QA Plan',
    '',
    '- EndToEnd',
    '  - Copy Flows',
    '    * <P1> Author copies group selectors',
    '      - Open the group',
    '        - Group opens',
    '    * <P1> Author copies a single selector',
    '      - Select one selector',
    '        - Selector copies',
    '- Core Functional Flows',
    '  - Copy Flows',
    '    * <P2> Nested copy preserves metadata',
    '      - Copy nested object',
    '        - Metadata survives',
  ].join('\n'),
  acceptanceCriteria: [
    { acId: 'AC1', acText: 'Copy selectors' },
    { acId: 'AC2', acText: 'Copy groups' },
  ],
  riskVectors: [
    { riskId: 'RISK-001', priority: 'P0' },
    { riskId: 'RISK-002', priority: 'P2' },
  ],
})

const expectedArtifactKeys = [
  'context/coverage_ledger_BCIN-8194.md::## Feature Summary',
  'context/coverage_ledger_BCIN-8194.md::## Acceptance Criteria Traceability',
  'context/jira_issue_BCIN-8194.md::(document)',
  'context/notes_BCIN-8194.md::## Design Intent',
  'context/notes_BCIN-8194.md::## Open Questions',
]

const expectedScenarioPaths = [
  'EndToEnd > Copy Flows > Author copies group selectors',
  'EndToEnd > Copy Flows > Author copies a single selector',
  'Core Functional Flows > Copy Flows > Nested copy preserves metadata',
]

describe('buildPhase5aSeedModel', () => {
  it('emits every artifact/section identity exactly once in stable order', () => {
    const model = buildPhase5aSeedModel(fixtureInputs())
    const keys = model.identities.artifactSections.map((row) => row.key)
    expect(keys).toEqual(expectedArtifactKeys)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('emits one preservation identity per prior-draft scenario path', () => {
    const model = buildPhase5aSeedModel(fixtureInputs())
    const paths = model.identities.scenarios.map((row) => row.renderedPlanPath)
    expect(paths).toEqual(expectedScenarioPaths)
    expect(new Set(paths).size).toBe(paths.length)
  })

  it('emits exactly the ten canonical checklist sections', () => {
    const model = buildPhase5aSeedModel(fixtureInputs())
    expect(model.identities.checklistSections.map((row) => row.section)).toEqual([...CANONICAL_TOP_LAYERS])
  })

  it('emits one AC identity per ledger acceptance criterion', () => {
    const model = buildPhase5aSeedModel(fixtureInputs())
    expect(model.identities.acceptanceCriteria.map((row) => row.acId)).toEqual(['AC1', 'AC2'])
  })

  it('emits all nine coverage-completeness lens identities', () => {
    const model = buildPhase5aSeedModel(fixtureInputs())
    expect(model.identities.lenses.map((row) => row.lensId))
      .toEqual(COVERAGE_COMPLETENESS_LENSES.map((lens) => lens.id))
  })

  it('emits one risk identity per ledger risk vector', () => {
    const model = buildPhase5aSeedModel(fixtureInputs())
    expect(model.identities.risks.map((row) => ({
      riskId: row.riskId,
      priority: row.priority,
      key: row.key,
    }))).toEqual([
      { riskId: 'RISK-001', priority: 'P0', key: 'risk:RISK-001' },
      { riskId: 'RISK-002', priority: 'P2', key: 'risk:RISK-002' },
    ])
    expect(model.identities.risks.every((row) => row.coverage === PHASE5A_UNRESOLVED_SENTINEL)).toBe(true)
  })

  it('keeps semantic judgment fields as the reserved unresolved sentinel', () => {
    const model = buildPhase5aSeedModel(fixtureInputs())
    expect(model.unresolvedSentinel).toBe(PHASE5A_UNRESOLVED_SENTINEL)
    expect(PHASE5A_UNRESOLVED_SENTINEL).toMatch(/^__PHASE5A_UNRESOLVED__$/)
    for (const row of model.identities.artifactSections) {
      expect(row.disposition).toBe(PHASE5A_UNRESOLVED_SENTINEL)
      expect(row.mappedPlanSection).toBe(PHASE5A_UNRESOLVED_SENTINEL)
      expect(row.notes).toBe(PHASE5A_UNRESOLVED_SENTINEL)
    }
    for (const row of model.identities.scenarios) {
      expect(row.priorRoundStatus).toBe('present')
      expect(row.currentRoundStatus).toBe(PHASE5A_UNRESOLVED_SENTINEL)
      expect(row.disposition).toBe(PHASE5A_UNRESOLVED_SENTINEL)
    }
  })

  it('is deterministic for identical inputs', () => {
    const left = buildPhase5aSeedModel(fixtureInputs())
    const right = buildPhase5aSeedModel(fixtureInputs())
    expect(left).toEqual(right)
  })
})

describe('renderPhase5aSeed + buildPhase5aSeedManifest', () => {
  it('renders every required identity exactly once as Markdown worklist rows', () => {
    const model = buildPhase5aSeedModel(fixtureInputs())
    const markdown = renderPhase5aSeed(model)
    expect(markdown).toContain('## Artifact Inventory')
    expect(markdown).toContain('## Context Artifact Coverage Audit')
    expect(markdown).toContain('## Coverage Preservation Audit')
    expect(markdown).toContain('## Section Review Checklist')
    expect(markdown).toContain('## Acceptance Criteria Coverage Audit')
    expect(markdown).toContain('## Coverage Completeness Lens Audit')
    expect(markdown).toContain('## Risk Traceability Audit')

    for (const key of expectedArtifactKeys) {
      const [path, section] = key.split('::')
      expect(markdown).toContain(`| ${path} | ${section} | ${PHASE5A_UNRESOLVED_SENTINEL} |`)
    }
    for (const path of expectedScenarioPaths) {
      expect(markdown).toContain(`| ${path} | present | ${PHASE5A_UNRESOLVED_SENTINEL} |`)
    }
    for (const section of CANONICAL_TOP_LAYERS) {
      expect(markdown).toContain(`| ${section} | ${PHASE5A_UNRESOLVED_SENTINEL} |`)
    }
    expect(markdown).toContain(`| AC1 | Copy selectors | ${PHASE5A_UNRESOLVED_SENTINEL} |`)
    expect(markdown).toContain(`| AC2 | Copy groups | ${PHASE5A_UNRESOLVED_SENTINEL} |`)
    for (const lens of COVERAGE_COMPLETENESS_LENSES) {
      expect(markdown).toContain(`| ${lens.id} | ${lens.name} | ${PHASE5A_UNRESOLVED_SENTINEL} |`)
    }
    expect(markdown).toContain(`| RISK-001 | P0 | ${PHASE5A_UNRESOLVED_SENTINEL} |`)
    expect(markdown).toContain(`| RISK-002 | P2 | ${PHASE5A_UNRESOLVED_SENTINEL} |`)

    expect(markdown).not.toMatch(/\/Users\//)
    expect(markdown).not.toMatch(/\d{4}-\d{2}-\d{2}T/)
  })

  it('produces byte-identical Markdown and digest for the same inputs', () => {
    const inputs = fixtureInputs()
    const inputHashes = {
      prior_draft: sha256(inputs.priorDraftMarkdown),
      context_artifacts: sha256(JSON.stringify(inputs.contextArtifacts)),
      acceptance_criteria: sha256(JSON.stringify(inputs.acceptanceCriteria)),
      risk_vectors: sha256(JSON.stringify(inputs.riskVectors)),
    }
    const generatorDigest = sha256('phase5a-review-seed-generator')

    const firstModel = buildPhase5aSeedModel(inputs)
    const secondModel = buildPhase5aSeedModel(inputs)
    const firstMarkdown = renderPhase5aSeed(firstModel)
    const secondMarkdown = renderPhase5aSeed(secondModel)
    expect(firstMarkdown).toBe(secondMarkdown)

    const firstManifest = buildPhase5aSeedManifest({
      model: firstModel,
      inputHashes,
      generatorDigest,
    })
    const secondManifest = buildPhase5aSeedManifest({
      model: secondModel,
      inputHashes,
      generatorDigest,
    })
    expect(JSON.stringify(firstManifest)).toBe(JSON.stringify(secondManifest))
    expect(firstManifest.schema_version).toBe(PHASE5A_REVIEW_SEED_SCHEMA_VERSION)
    expect(firstManifest.generator_digest).toBe(generatorDigest)
    expect(firstManifest.input_hashes).toEqual(inputHashes)
    expect(firstManifest.ordered_identities).toEqual(firstModel.orderedIdentities)
    expect(firstManifest.seed_digest).toMatch(/^[a-f0-9]{64}$/)
    expect(firstManifest).not.toHaveProperty('generated_at')
    expect(JSON.stringify(firstManifest)).not.toMatch(/\/Users\//)
  })

  it('changes the seed digest when a normalized input hash changes', () => {
    const model = buildPhase5aSeedModel(fixtureInputs())
    const baseHashes = {
      prior_draft: sha256('draft-a'),
      context_artifacts: sha256('ctx-a'),
      acceptance_criteria: sha256('ac-a'),
      risk_vectors: sha256('risk-a'),
    }
    const left = buildPhase5aSeedManifest({
      model,
      inputHashes: baseHashes,
      generatorDigest: sha256('gen'),
    })
    const right = buildPhase5aSeedManifest({
      model,
      inputHashes: { ...baseHashes, prior_draft: sha256('draft-b') },
      generatorDigest: sha256('gen'),
    })
    expect(left.seed_digest).not.toBe(right.seed_digest)
  })
})

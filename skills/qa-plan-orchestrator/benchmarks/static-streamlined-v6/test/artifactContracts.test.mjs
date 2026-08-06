import { describe, expect, it } from 'vitest'

const loadSubject = async () => import('../lib/artifactContracts.mjs').catch(() => ({
  mandatoryOutputsFor: () => [],
  validateOutputSet: () => ['module missing'],
  validateRunArtifacts: () => ['module missing'],
}))

const identity = Object.freeze({
  profile_id: 'static-s4', profile_revision: 3, cohort_generation: 1,
  profile_sha256: 'a'.repeat(64), trial_id: 's4-repeat-1', sequence_index: 0,
  responsibility: 'coverage_spine',
})
const SOURCE_REF = 'sources/context/jira_issue_BCIN-8194.md#AC-1'
const SPINE_RISK = Object.freeze({
  risk_id: 'RISK-001', priority: 'P1', statement: 'Saved state can be lost', source_refs: [SOURCE_REF],
})

const jsonOutput = (extra = {}, identityPatch = {}) => ({
  artifact_identity: { ...identity, ...identityPatch },
  ...extra,
})

const markdownOutput = (body = '# Projection', identityPatch = {}) => (
  `<!-- artifact_identity: ${JSON.stringify({ ...identity, ...identityPatch })} -->\n${body}\n`
)

describe('stage artifact contracts', () => {
  it('pins every responsibility to its mandatory output names', async () => {
    const { mandatoryOutputsFor } = await loadSubject()
    expect(mandatoryOutputsFor('coverage_spine')).toEqual(['coverage_spine.json', 'coverage_spine.md'])
    expect(mandatoryOutputsFor('coverage_package')).toEqual([
      'coverage_ledger.json', 'coverage_ledger.md', 'matrix_coverage.json', 'qa_plan_draft.md',
    ])
    expect(mandatoryOutputsFor('coverage_ledger')).toEqual(['coverage_ledger.json', 'coverage_ledger.md', 'matrix_coverage.json'])
    expect(mandatoryOutputsFor('canonical_draft')).toEqual(['qa_plan_draft.md', 'draft_validation.json'])
    expect(mandatoryOutputsFor('unified_audit')).toEqual(['audit_package.json', 'audit_package.md', 'checkpoint_review.json'])
    expect(mandatoryOutputsFor('coverage_xf_audit')).toEqual(['coverage_xf_audit.json', 'coverage_xf_audit.md'])
    expect(mandatoryOutputsFor('checkpoint_quality_audit')).toEqual([
      'checkpoint_quality_audit.json', 'checkpoint_quality_audit.md', 'checkpoint_review.json',
    ])
    expect(mandatoryOutputsFor('final_refactor')).toEqual([
      'qa_plan_final_candidate.md', 'finding_resolutions.json', 'final_validation.json',
    ])
  })

  it('accepts identity-bound coverage-spine outputs and rejects missing or wrong producers', async () => {
    const { validateOutputSet } = await loadSubject()
    const manifest = {
      call_manifest_schema_version: 1, ...identity,
      output_paths: ['coverage_spine.json', 'coverage_spine.md'],
    }
    const outputs = {
      'coverage_spine.json': jsonOutput({ coverage_spine_schema_version: 1, coordinates: [{ coordinate_id: 'coord-1', risk_ids: ['RISK-001'], source_refs: [SOURCE_REF], declared_interactions: [], boundary_values: [] }], risks: [SPINE_RISK] }),
      'coverage_spine.md': markdownOutput(),
    }

    expect(validateOutputSet(manifest, outputs)).toEqual([])
    expect(validateOutputSet(manifest, { 'coverage_spine.json': outputs['coverage_spine.json'] })).toContain('missing mandatory output: coverage_spine.md')
    expect(validateOutputSet(manifest, {
      ...outputs,
      'coverage_spine.json': jsonOutput({ coverage_spine_schema_version: 1, coordinates: [] }, { responsibility: 'coverage_package' }),
    })).toContain('coverage_spine.json producer identity mismatch')
    expect(validateOutputSet(manifest, {
      ...outputs,
      'coverage_spine.json': jsonOutput({ coverage_spine_schema_version: 1, coordinates: [{}], risks: [SPINE_RISK] }),
    })).toContain('coverage_spine coordinates must be non-empty and use the normative coordinate schema')
  })

  it('rejects empty or shallow normative bodies for every responsibility', async () => {
    const { validateOutputSet } = await loadSubject()
    const check = (responsibility, outputPaths, outputs) => validateOutputSet({
      call_manifest_schema_version: 1, ...identity, responsibility, output_paths: outputPaths,
    }, outputs)
    const jsonFor = (responsibility, extra) => jsonOutput(extra, { responsibility })
    const mdFor = (responsibility, body = '') => markdownOutput(body, { responsibility })

    expect(check('coverage_package', ['coverage_ledger.json', 'coverage_ledger.md', 'matrix_coverage.json', 'qa_plan_draft.md'], {
      'coverage_ledger.json': jsonFor('coverage_package', { coverage_ledger_schema_version: 1 }),
      'coverage_ledger.md': mdFor('coverage_package'),
      'matrix_coverage.json': jsonFor('coverage_package', { matrix_coverage_schema_version: 1 }),
      'qa_plan_draft.md': mdFor('coverage_package'),
    })).toEqual(expect.arrayContaining(['coverage ledger requires non-empty coordinates and risks', 'matrix coverage requires non-empty unique coordinate_ids', 'qa_plan_draft.md body is empty']))
    expect(check('coverage_ledger', ['coverage_ledger.json', 'coverage_ledger.md', 'matrix_coverage.json'], {
      'coverage_ledger.json': jsonFor('coverage_ledger', { coverage_ledger_schema_version: 1, coordinates: [], risks: [] }),
      'coverage_ledger.md': mdFor('coverage_ledger'),
      'matrix_coverage.json': jsonFor('coverage_ledger', { matrix_coverage_schema_version: 1, coordinate_ids: [] }),
    })).toContain('coverage ledger requires non-empty coordinates and risks')
    expect(check('canonical_draft', ['qa_plan_draft.md', 'draft_validation.json'], {
      'qa_plan_draft.md': mdFor('canonical_draft'),
      'draft_validation.json': jsonFor('canonical_draft', { draft_validation_schema_version: 1 }),
    })).toContain('draft_validation.json violations must be an array')
    expect(check('unified_audit', ['audit_package.json', 'audit_package.md', 'checkpoint_review.json'], {
      'audit_package.json': jsonFor('unified_audit', { audit_package_schema_version: 1, responsibilities: { coverage: { status: 'pass', findings: [] }, xf: { status: 'pass', findings: [] }, checkpoint: { status: 'pass', findings: [] }, quality: { status: 'pass', findings: [] } } }),
      'audit_package.md': mdFor('unified_audit', '# audit'),
      'checkpoint_review.json': jsonFor('unified_audit', { checkpoint_review_schema_version: 1, publish_authorization: 'not_requested_benchmark' }),
    })).toContain('checkpoint_review.json requires evidence, ownership, blocker, and publish-readiness arrays')
    expect(check('coverage_xf_audit', ['coverage_xf_audit.json', 'coverage_xf_audit.md'], {
      'coverage_xf_audit.json': jsonFor('coverage_xf_audit', { audit_package_schema_version: 1, responsibilities: { coverage: {}, xf: {} } }),
      'coverage_xf_audit.md': mdFor('coverage_xf_audit'),
    })).toContain('coverage_xf_audit.json responsibilities do not satisfy the normative audit schema')
    expect(check('checkpoint_quality_audit', ['checkpoint_quality_audit.json', 'checkpoint_quality_audit.md', 'checkpoint_review.json'], {
      'checkpoint_quality_audit.json': jsonFor('checkpoint_quality_audit', { audit_package_schema_version: 1, responsibilities: { checkpoint: {}, quality: {} } }),
      'checkpoint_quality_audit.md': mdFor('checkpoint_quality_audit'),
      'checkpoint_review.json': jsonFor('checkpoint_quality_audit', { checkpoint_review_schema_version: 1, publish_authorization: 'not_requested_benchmark' }),
    })).toContain('checkpoint_quality_audit.json responsibilities do not satisfy the normative audit schema')
    expect(check('final_refactor', ['qa_plan_final_candidate.md', 'finding_resolutions.json', 'final_validation.json'], {
      'qa_plan_final_candidate.md': mdFor('final_refactor'),
      'finding_resolutions.json': jsonFor('final_refactor', { finding_resolutions_schema_version: 1 }),
      'final_validation.json': jsonFor('final_refactor', { final_validation_schema_version: 1 }),
    })).toEqual(expect.arrayContaining(['qa_plan_final_candidate.md body is empty', 'finding_resolutions.json resolutions must be an array', 'final_validation.json violations must be an array']))
  })

  it('validates spine/ledger/final binding, audit objects, matrix coverage, findings, and final dispositions', async () => {
    const { validateRunArtifacts } = await loadSubject()
    const artifacts = {
      spine: { coordinates: [{ coordinate_id: 'coord-1', risk_ids: ['RISK-001'], source_refs: [SOURCE_REF] }] },
      ledger: {
        coordinates: [{ coordinate_id: 'coord-1', disposition: 'covered', scenario_ids: ['S-001'], source_refs: [SOURCE_REF], risk_ids: ['RISK-001'], execution_route: 'Library', observable_oracle: 'saved state' }],
        risks: [{ risk_id: 'RISK-001', scenario_ids: ['S-001'] }],
      },
      matrixInventory: { coordinates: [{ coordinate_id: 'coord-1' }], blocking_source_gaps: [] },
      matrixCoverage: { coordinate_ids: ['coord-1'] },
      finalScenarioIds: ['S-001'],
      audits: { coverage: { status: 'pass', findings: [] }, xf: { status: 'pass', findings: [] }, checkpoint: { status: 'pass', findings: [] }, quality: { status: 'pass', findings: [] } },
      findingResolutions: [],
    }

    expect(validateRunArtifacts(artifacts)).toEqual([])
    expect(validateRunArtifacts({ ...artifacts, finalScenarioIds: [] })).toContain('covered coordinate coord-1 has no final scenario')
    expect(validateRunArtifacts({ ...artifacts, spine: { coordinates: [...artifacts.spine.coordinates, { coordinate_id: 'coord-2', risk_ids: ['RISK-002'], source_refs: [SOURCE_REF] }] } }))
      .toContain('spine coordinate has no ledger disposition: coord-2')
    expect(validateRunArtifacts({ ...artifacts, ledger: { ...artifacts.ledger, risks: [] } }))
      .toContain('spine risk has no ledger/scenario binding: RISK-001')
    expect(validateRunArtifacts({
      ...artifacts,
      ledger: { ...artifacts.ledger, coordinates: [{ ...artifacts.ledger.coordinates[0], disposition: 'blocked' }] },
    })).toContain('final disposition remains blocked: coord-1')
    expect(validateRunArtifacts({ ...artifacts, audits: { coverage: artifacts.audits.coverage } }))
      .toContain('missing audit responsibility: xf')
  })

  it('executes every audit closure check against final artifacts', async () => {
    const { validateRunArtifacts } = await loadSubject()
    const finding = {
      finding_id: 'FIND-001', severity: 'important', source_refs: [SOURCE_REF], ledger_refs: ['coord-1'],
      requested_change: 'Retain the saved-state scenario',
      closure_checks: [
        { type: 'scenario_exists', scenario_id: 'S-001' },
        { type: 'ledger_binding_exists', coordinate_id: 'coord-1', scenario_id: 'S-001' },
        { type: 'source_ref_exists', source_ref: SOURCE_REF },
        { type: 'matrix_row_covered', coordinate_id: 'coord-1' },
        { type: 'journey_chain_exists', scenario_id: 'S-001' },
        { type: 'text_contains', text: 'saved state' },
      ],
    }
    const artifacts = {
      spine: { coordinates: [{ coordinate_id: 'coord-1', risk_ids: ['RISK-001'], source_refs: [SOURCE_REF] }] },
      ledger: { coordinates: [{ coordinate_id: 'coord-1', disposition: 'covered', scenario_ids: ['S-001'], source_refs: [SOURCE_REF], risk_ids: ['RISK-001'], execution_route: 'Library', observable_oracle: 'saved state' }], risks: [{ risk_id: 'RISK-001', scenario_ids: ['S-001'] }] },
      matrixInventory: { coordinates: [{ coordinate_id: 'coord-1' }], blocking_source_gaps: [] },
      matrixCoverage: { coordinate_ids: ['coord-1'] }, finalScenarioIds: ['S-001'], journeyScenarioIds: ['S-001'], finalText: 'observable saved state',
      audits: { coverage: { status: 'blocking', findings: [finding] }, xf: { status: 'pass', findings: [] }, checkpoint: { status: 'pass', findings: [] }, quality: { status: 'pass', findings: [] } },
      findingResolutions: [{ finding_id: 'FIND-001', status: 'resolved', final_plan_sections: ['Coverage Draft'], scenario_ids: ['S-001'] }],
    }
    expect(validateRunArtifacts(artifacts)).toEqual([])
    expect(validateRunArtifacts({ ...artifacts, finalScenarioIds: [] })).toContain('closure check failed: FIND-001 scenario_exists')
    expect(validateRunArtifacts({ ...artifacts, findingResolutions: [{ ...artifacts.findingResolutions[0], status: 'disputed' }] }))
      .toContain('finding resolution is not terminal: FIND-001')
    expect(validateRunArtifacts({ ...artifacts, findingResolutions: [{ ...artifacts.findingResolutions[0], scenario_ids: [] }] }))
      .toContain('finding resolution is not terminal: FIND-001')
  })
})

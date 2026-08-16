// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase5a.mjs
// (batch-8, Finding 2 fix). postValidatePhase5a wires
// validateCoveragePreservationAudit into runValidations as the "phase5a
// coverage preservation audit" check — a phase4b scenario silently missing
// from the phase5a draft, with no matching row in the review notes'
// `## Coverage Preservation Audit` table, must halt the phase. Neutralizing
// this check's `result` to `{ ok: true, failures: [] }` (the exact mutation
// the reviewer applied to phase5b's sibling check) must turn this test red.
import { describe, it, expect, afterEach } from 'vitest'
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase5a } from '../../lib/postValidate/postValidatePhase5a.mjs'
import { shouldCertifyPhase5a } from '../../lib/reviewLoop/legacyBoundaryReplayPolicy.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'
import {
  resolveNextReviewRound,
  reviewRoundPaths,
} from '../../lib/reviewLoop/reviewRoundPaths.mjs'

const TWO_SCENARIOS = [
  '- Sorting',
  '    - Ascending',
  '        - <P1> scenario alpha',
  '            - Applies to: Library-Report/grid',
  '            - step alpha',
  '        - <P1> scenario beta',
  '            - Applies to: Library-Report/grid',
  '            - step beta',
  '',
].join('\n')

const ONE_SCENARIO_SILENTLY_DROPPED = [
  '- Sorting',
  '    - Ascending',
  '        - <P1> scenario alpha',
  '            - Applies to: Library-Report/grid',
  '            - step alpha',
  '',
].join('\n')

const REVIEW_NOTES_NO_AUDIT_ROW = '# Review Notes\n\nNo coverage preservation audit table supplied.\n'
const REVIEW_DELTA_RETURN = '## Final Disposition\n- return phase5a\n'

async function buildFixture(featureId, { afterDraft }) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase5a-coverage-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), TWO_SCENARIOS)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), afterDraft)
  writeFileSync(join(runDir, 'context', `review_notes_${featureId}.md`), REVIEW_NOTES_NO_AUDIT_ROW)
  writeFileSync(join(runDir, 'context', `review_delta_${featureId}.md`), REVIEW_DELTA_RETURN)
  writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.json`), '{"candidates":[]}\n')
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

describe('postValidatePhase5a — coverage preservation audit is wired to a real halt', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts when phase5a silently drops a phase4b scenario with no audit row', async () => {
    const featureId = 'TEST-5A-COVERAGE-DROP'
    runDir = await buildFixture(featureId, { afterDraft: ONE_SCENARIO_SILENTLY_DROPPED })

    let caught = null
    try {
      await postValidatePhase5a(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase5a must reject a silent scenario drop with no audit row').not.toBeNull()
    expect(caught.message).toContain('phase5a coverage preservation audit')
    expect(caught.message).toContain('## Coverage Preservation Audit is required')
  })

  it('archives both immutable agent outputs when a reviewed round fails validation', async () => {
    const featureId = 'TEST-5A-ARCHIVE-ROUND'
    runDir = await buildFixture(featureId, { afterDraft: ONE_SCENARIO_SILENTLY_DROPPED })
    const reviewOutput = join(runDir, 'phase5a_review_output_r1.md')
    const refactorOutput = join(runDir, 'phase5a_refactor_output_r1.md')
    writeFileSync(reviewOutput, '## Review Summary\n')
    writeFileSync(refactorOutput, '## Refactor Summary\n')

    await expect(
      postValidatePhase5a(featureId, runDir, await loadState(featureId, runDir))
    ).rejects.toThrow(/validation-failed/)

    expect(existsSync(reviewOutput)).toBe(false)
    expect(existsSync(refactorOutput)).toBe(false)
    const archived = readdirSync(runDir).filter((name) => name.includes('.rejected-'))
    expect(archived).toEqual(expect.arrayContaining([
      expect.stringMatching(/^phase5a_review_output_r1\.md\.rejected-/),
      expect.stringMatching(/^phase5a_refactor_output_r1\.md\.rejected-/),
    ]))
  })

  it('archives the complete immutable set and advances after a failed new-style round', async () => {
    const featureId = 'TEST-5A-IMMUTABLE-RETRY'
    runDir = await buildFixture(featureId, { afterDraft: ONE_SCENARIO_SILENTLY_DROPPED })
    const paths = reviewRoundPaths({ phaseId: 'phase5a', featureId, runDir, round: 1 })
    writeFileSync(paths.reviewOutput, '## Review Summary\n')
    writeFileSync(paths.refactorOutput, '## Refactor Summary\n')
    writeFileSync(paths.reviewNotes, REVIEW_NOTES_NO_AUDIT_ROW)
    writeFileSync(paths.reviewDelta, REVIEW_DELTA_RETURN)

    const state = await loadState(featureId, runDir)
    await expect(postValidatePhase5a(featureId, runDir, state)).rejects.toThrow(/validation-failed/)

    for (const path of [
      paths.reviewOutput,
      paths.refactorOutput,
      paths.reviewNotes,
      paths.reviewDelta,
      paths.draft,
    ]) {
      expect(existsSync(path), `${path} should be archived`).toBe(false)
    }
    await expect(resolveNextReviewRound({
      phaseId: 'phase5a',
      runDir,
      task: state.task,
    })).resolves.toBe(2)
  })

  it('archives both agent outputs when a return verdict produced no draft change', async () => {
    const featureId = 'TEST-5A-NO-DIFF-ARCHIVE'
    runDir = await buildFixture(featureId, { afterDraft: TWO_SCENARIOS })
    const reviewOutput = join(runDir, 'phase5a_review_output_r1.md')
    const refactorOutput = join(runDir, 'phase5a_refactor_output_r1.md')
    writeFileSync(reviewOutput, '## Review Summary\n')
    writeFileSync(refactorOutput, '## Refactor Summary\n')

    await expect(
      postValidatePhase5a(featureId, runDir, await loadState(featureId, runDir))
    ).rejects.toThrow(/phase5a-no-diff/)

    expect(existsSync(reviewOutput)).toBe(false)
    expect(existsSync(refactorOutput)).toBe(false)
  })

  it('a legacy run (no coverage_ledger JSON risk machinery) never fails risk traceability', async () => {
    const featureId = 'TEST-5A-LEGACY-INERT'
    runDir = await buildFixture(featureId, { afterDraft: ONE_SCENARIO_SILENTLY_DROPPED })

    let caught = null
    try {
      await postValidatePhase5a(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }

    expect(caught).not.toBeNull()
    expect(caught.message).not.toContain('risk traceability')
    expect(existsSync(join(runDir, 'context', `risk_traceability_${featureId}.json`))).toBe(false)
  })

  it('prefers immutable round artifacts over conflicting legacy stable paths', async () => {
    const featureId = 'TEST-5A-ROUND-PATH'
    runDir = await buildFixture(featureId, { afterDraft: TWO_SCENARIOS })
    writeFileSync(
      join(runDir, 'context', `review_notes_${featureId}_phase5a_r1.md`),
      REVIEW_NOTES_NO_AUDIT_ROW
    )
    writeFileSync(
      join(runDir, 'context', `review_delta_${featureId}_phase5a_r1.md`),
      '## Final Disposition\n- accept\n'
    )

    let caught = null
    try {
      await postValidatePhase5a(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }

    expect(caught?.message || '').not.toContain('phase5a-no-diff')
  })
})

// Task 4 Step 5: the risk traceability hard gate. When the coverage ledger
// carries risk_vectors[], every P0/P1 risk must be DIRECT through a verified
// route before `accept` — a scenario that merely references the risk id without
// carrying its precondition/transition/typed oracle is `partial` and blocks.
describe('postValidatePhase5a — risk traceability hard gate', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  const P0_RISK = {
    id: 'risk_1a2b3c4d',
    display_id: 'RISK-1',
    kind: 'state-transition',
    priority: 'P0',
    source_refs: ['jira_issue_TEST.md#outline-toggle'],
    preconditions: ['grid report open in outline mode'],
    transitions: ['uncheck the hierarchical sort checkbox'],
    boundaries: [],
    oracle: 'rows reorder into hierarchical sort order',
    coordinates: ['Library-Report/grid'],
    evidence_status: 'available',
  }

  const PARTIAL_RISK_REFS_DRAFT = [
    '- Sorting',
    '    - Ascending',
    '        - <P1> scenario alpha',
    '            - Applies to: Library-Report/grid',
    '            - Risk refs: risk_1a2b3c4d',
    '            - step alpha',
    '',
  ].join('\n')

  it('halts when a P0 risk vector has only partial coverage, and writes the traceability artifact', async () => {
    const featureId = 'TEST-5A-RISK-TRACE'
    runDir = await buildFixture(featureId, { afterDraft: PARTIAL_RISK_REFS_DRAFT })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), PARTIAL_RISK_REFS_DRAFT)
    writeFileSync(join(runDir, 'context', `review_delta_${featureId}.md`), '## Final Disposition\n- accept\n')
    writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.json`), JSON.stringify({ risk_vectors: [P0_RISK], id_migrations: [] }))

    let caught = null
    try {
      await postValidatePhase5a(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase5a must reject a partial-only P0 risk').not.toBeNull()
    expect(caught.message).toContain('phase5a risk traceability')
    expect(caught.message).toContain('RISK-1 (P0)')
    expect(caught.message).toContain('## Risk Traceability Audit')

    const artifact = JSON.parse(readFileSync(join(runDir, 'context', `risk_traceability_${featureId}.json`), 'utf8'))
    expect(artifact.rows).toHaveLength(1)
    expect(artifact.rows[0]).toMatchObject({ risk_id: 'risk_1a2b3c4d', coverage: 'partial', scenario_titles: ['scenario alpha'] })
    expect(typeof artifact.rows[0].reason).toBe('string')
  })
})

// Task 5 Step 5 + the Task 4B MANDATORY HANDOFF: the fixture-feasibility gate
// is wired into phase-5a acceptance with the run's frozen evidence inventory.
// A P0/P1 collapse whose evidence does not resolve against the run's context
// artifacts (an evidence-free collapse) must BLOCK 5a acceptance — bare
// id-shape checking is insufficient (references/phase4b-contract.md "Value
// Equivalence Enforcement").
describe('postValidatePhase5a — fixture feasibility gate blocks P0/P1 evidence-free collapse', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  const P1_EVIDENCE_FREE_SPINE = {
    dimensions: [{
      id: 'metric-data-type',
      priority: 'P1',
      values: [
        { value: 'Integer', class_id: 'numeric', role: 'representative', authorable: true, equivalence_status: 'verified', observability: { status: 'verified', oracle_kind: 'order_delta', required_probe: 'distinct_values', threshold: 2, preflight_evidence_ref: 'fixture-probe/CHK-12' } },
        { value: 'Long', class_id: 'numeric', role: 'collapsed', collapsed_into: 'Integer', covered_by_class: 'numeric', equivalence_status: 'verified', evidence_ids: ['CHG-404'] },
      ],
    }],
  }

  it('halts 5a acceptance when a P1 collapse cites evidence absent from the frozen inventory', async () => {
    const featureId = 'TEST-5A-FIXGATE'
    runDir = await buildFixture(featureId, { afterDraft: TWO_SCENARIOS })
    writeFileSync(join(runDir, 'context', `review_delta_${featureId}.md`), '## Final Disposition\n- accept\n')
    // Context carries a traceability table WITHOUT CHG-404 — the spine's
    // collapse evidence is free-floating, so the gate must block.
    writeFileSync(join(runDir, 'context', `github_traceability_${featureId}.md`),
      '| change_id | files |\n| --- | --- |\n| CHG-7 | comparator.ts |\n')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(P1_EVIDENCE_FREE_SPINE))

    let caught = null
    try {
      await postValidatePhase5a(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase5a must block a P0/P1 evidence-free collapse').not.toBeNull()
    expect(caught.message).toContain('phase5a fixture feasibility gate')
    expect(caught.message).toContain('frozen evidence inventory')
  })
})

// Task 4 (checklist 4, fix B1): deterministic Requires↔Provides fixture-
// capability compatibility gate, wired as a zero-or-one appended check
// (fixtureCompatibilityContract.mjs's buildFixtureCompatibilityCheck).
const PRE_REQUISITES_TABLE = [
  '## Pre-Requisites',
  '',
  '### Test Fixtures',
  '| Name | Shape | Purpose |',
  '| --- | --- | --- |',
].join('\n')

const DRAFT_UNSATISFIED_CAPABILITY = [
  PRE_REQUISITES_TABLE,
  '| DSH_BasicGrid | grid | tests |',
  'Fixture: DSH_BasicGrid',
  'Provides fixture capabilities: column-axis',
  '',
  '- EndToEnd',
  '    * <P1> Reorder rows on DSH_BasicGrid',
  '        - Requires fixture capabilities: row-axis',
  '        - Open DSH_BasicGrid',
  '            - Drag a row',
  '                - Row order updates',
  '',
].join('\n')

const DRAFT_SATISFIED_CAPABILITY = [
  PRE_REQUISITES_TABLE,
  '| DSH_BasicGrid | grid | tests |',
  'Fixture: DSH_BasicGrid',
  'Provides fixture capabilities: column-axis; axis-cardinality=3',
  '',
  '- EndToEnd',
  '    * <P1> Reorder columns on DSH_BasicGrid',
  '        - Requires fixture capabilities: column-axis; axis-cardinality>=2',
  '        - Open DSH_BasicGrid',
  '            - Drag the third column left',
  '                - Column order updates',
  '',
].join('\n')

const DRAFT_NO_ANNOTATIONS = [
  '- EndToEnd',
  '    * <P1> Open the dashboard',
  '        - Open the dashboard',
  '            - Dashboard loads',
  '',
].join('\n')

// Disposition = accept, so postValidatePhase5a's no-diff gate is satisfied
// even with before === after — isolates every OTHER phase5a check's outcome
// from this describe block's assertions (only the fixture-capability check's
// own record entry is under test).
const REVIEW_DELTA_ACCEPT = '## Final Disposition\n- accept\n'

async function buildFixtureCompatFixture(featureId, draft) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase5a-fixture-compat-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), draft)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), draft)
  writeFileSync(join(runDir, 'context', `review_notes_${featureId}.md`), REVIEW_NOTES_NO_AUDIT_ROW)
  writeFileSync(join(runDir, 'context', `review_delta_${featureId}.md`), REVIEW_DELTA_ACCEPT)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

function readPostValidationRecord(runDir, phaseId) {
  return JSON.parse(readFileSync(join(runDir, 'eval', `${phaseId}_post_validation.json`), 'utf8'))
}

describe('postValidatePhase5a — fixture capability compatibility (Task 4, C4)', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts and names the unmet fixture capability when no referenced fixture satisfies a scenario requirement', async () => {
    const featureId = 'TEST-5A-FIXTURE-COMPAT-UNSATISFIED'
    runDir = await buildFixtureCompatFixture(featureId, DRAFT_UNSATISFIED_CAPABILITY)
    const state = await loadState(featureId, runDir)

    let caught = null
    try {
      await postValidatePhase5a(featureId, runDir, state)
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase5a must reject an unsatisfied fixture-capability requirement').not.toBeNull()
    expect(caught.message).toContain('phase5a fixture capability compatibility')
    expect(caught.message).toContain('DSH_BasicGrid [row-axis(absent)]')
  })

  it('appends an ok:true entry to the post-validation record when the requirement is satisfied', async () => {
    const featureId = 'TEST-5A-FIXTURE-COMPAT-SATISFIED'
    runDir = await buildFixtureCompatFixture(featureId, DRAFT_SATISFIED_CAPABILITY)
    const state = await loadState(featureId, runDir)

    try {
      await postValidatePhase5a(featureId, runDir, state)
    } catch { /* unrelated checks may legitimately halt this minimal draft */ }

    const record = readPostValidationRecord(runDir, 'phase5a')
    const entry = record.validators.find((v) => v.name === 'phase5a_fixture_capability_compatibility')
    expect(entry, 'fixture capability compatibility check must be wired into phase5a').toBeDefined()
    expect(entry.ok).toBe(true)
    expect(entry.failures).toEqual([])
  })

  it('appends zero fixture-capability checks for a plan with no capability annotations (backward compatible)', async () => {
    const featureId = 'TEST-5A-FIXTURE-COMPAT-ZERO-ANNOTATION'
    runDir = await buildFixtureCompatFixture(featureId, DRAFT_NO_ANNOTATIONS)
    const state = await loadState(featureId, runDir)

    try {
      await postValidatePhase5a(featureId, runDir, state)
    } catch { /* unrelated checks may legitimately halt this minimal draft */ }

    const record = readPostValidationRecord(runDir, 'phase5a')
    const entry = record.validators.find((v) => v.name === 'phase5a_fixture_capability_compatibility')
    expect(entry, 'a zero-annotation plan must append zero fixture-capability checks').toBeUndefined()
  })
})

// BCIN-8194 backtest fix 2 — the no-diff gate against the phase's REAL input.
// Phase 4.5 (the XF audit) injects scenarios between phase4b and phase5a. While
// phase5a's baseline was phase4b, a phase5a draft byte-identical to its own
// input still "differed" from phase4b (by the injected scenario), so the gate
// passed vacuously: the backtest closed PHASE_5A_COMPLETE on an unedited draft
// with a `return phase5a` disposition standing, carrying five blocking findings
// — including a P0 value misbinding — into phase 5b.
const XF_INJECTED = [
  TWO_SCENARIOS.trimEnd(),
  '        - <P1> scenario gamma (XF-injected)',
  '            - Applies to: Library-Report/grid',
  '            - step gamma',
  '',
].join('\n')

describe('postValidatePhase5a — no-diff gate baselines on the phase\'s own input (BCIN-8194)', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  async function buildXfFixture(featureId, { afterDraft, disposition = REVIEW_DELTA_RETURN }) {
    runDir = mkdtempSync(join(tmpdir(), 'phase5a-xf-nodiff-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), TWO_SCENARIOS)
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), XF_INJECTED)
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), afterDraft)
    writeFileSync(join(runDir, 'context', `review_notes_${featureId}.md`), REVIEW_NOTES_NO_AUDIT_ROW)
    writeFileSync(join(runDir, 'context', `review_delta_${featureId}.md`), disposition)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
    return loadState(featureId, runDir)
  }

  it('halts phase5a-no-diff when the draft is byte-identical to the phase4_5 draft it was given', async () => {
    const state = await buildXfFixture('TEST-5A-XF-NODIFF', { afterDraft: XF_INJECTED })

    let caught = null
    try { await postValidatePhase5a('TEST-5A-XF-NODIFF', runDir, state) } catch (err) { caught = err }

    expect(caught, 'an unedited phase5a draft must halt even when phase 4.5 injected scenarios').not.toBeNull()
    expect(caught.message).toContain('HALT_REASON: phase5a-no-diff')
    // The halt must name the phase4_5 draft as EXPECTED_INPUT — naming phase4b
    // is what made the gate vacuous in the first place.
    expect(caught.message).toContain('qa_plan_phase4_5_r1.md')
    expect(caught.message).not.toContain('EXPECTED_INPUT: ' + join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'))
  })

  it('does not halt when phase5a actually revised the phase4_5 draft', async () => {
    const revised = XF_INJECTED.replace('step gamma', 'step gamma, revised by the 5a reviewer')
    const state = await buildXfFixture('TEST-5A-XF-REVISED', { afterDraft: revised })

    let caught = null
    try { await postValidatePhase5a('TEST-5A-XF-REVISED', runDir, state) } catch (err) { caught = err }

    // Downstream validations still fail this minimal fixture; what matters is
    // that the no-diff gate is NOT the thing that stopped it.
    expect(String(caught?.message ?? '')).not.toContain('phase5a-no-diff')
  })
})

describe('postValidatePhase5a — seed evidence byte equality and semantic separation', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('fails PHASE5A_REVIEW_EVIDENCE_CHANGED when review notes bytes drift after refactor', async () => {
    const featureId = 'TEST-5A-SEED-BYTE'
    runDir = mkdtempSync(join(tmpdir(), 'phase5a-seed-byte-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    mkdirSync(join(runDir, 'seeds'), { recursive: true })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), TWO_SCENARIOS)
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), TWO_SCENARIOS.replace('step alpha', 'step alpha revised'))
    const notesPath = join(runDir, 'context', `review_notes_${featureId}_phase5a_r1.md`)
    const notes = '# notes\n'
    writeFileSync(notesPath, notes)
    writeFileSync(join(runDir, 'context', `review_delta_${featureId}_phase5a_r1.md`), REVIEW_DELTA_RETURN)
    writeFileSync(join(runDir, 'seeds', 'phase5a_review_r1.json'), JSON.stringify({
      schema_version: '1',
      ordered_identities: [],
      input_hashes: {},
      generator_digest: 'abc',
      seed_digest: '0'.repeat(64),
    }))
    writeFileSync(join(runDir, 'seeds', 'phase5a_review_r1.state.json'), JSON.stringify({
      seed_digest: '0'.repeat(64),
      hydrated_review_notes_sha256: 'deadbeef',
      seed_schema_version: '1',
    }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: featureId,
      phase5a_review_seed_enabled: true,
    }, null, 2))

    let caught = null
    try {
      await postValidatePhase5a(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }
    expect(caught?.code || String(caught?.message)).toMatch(/PHASE5A_REVIEW_EVIDENCE_CHANGED/)
  })

  it('still fails coverage-preservation for a complete but false clarified claim', async () => {
    const featureId = 'TEST-5A-FALSE-CLARIFIED'
    runDir = mkdtempSync(join(tmpdir(), 'phase5a-false-clarified-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), TWO_SCENARIOS)
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), ONE_SCENARIO_SILENTLY_DROPPED)
    const notes = [
      '## Coverage Preservation Audit',
      '| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |',
      '| --- | --- | --- | --- | --- | --- |',
      '| Sorting > Ascending > scenario alpha | present | preserved | draft | pass | kept |',
      '| Sorting > Ascending > scenario beta | present | clarified | draft | pass | falsely claims clarification |',
      '',
    ].join('\n')
    writeFileSync(join(runDir, 'context', `review_notes_${featureId}_phase5a_r1.md`), notes)
    writeFileSync(join(runDir, 'context', `review_delta_${featureId}_phase5a_r1.md`), REVIEW_DELTA_RETURN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))

    let caught = null
    try {
      await postValidatePhase5a(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }
    expect(String(caught?.message ?? '')).toMatch(/clarified|Coverage Preservation|does not preserve/i)
  })
})

function readFinalizePhase5aSuccessSource() {
  const source = readFileSync(new URL('../../lib/postValidate/postValidatePhase5a.mjs', import.meta.url), 'utf8')
  const start = source.indexOf('async function finalizePhase5aSuccess')
  const end = source.indexOf('export async function postValidatePhase5a')
  return { source, finalize: source.slice(start, end) }
}

describe('postValidatePhase5a — return phase5a stays in 5a', () => {
  it('shouldCertifyPhase5a stays false on ordinary self_loop and true on advance', () => {
    expect(shouldCertifyPhase5a({}, { action: 'self_loop' })).toBe(false)
    expect(shouldCertifyPhase5a({}, { action: 'advance' })).toBe(true)
  })

  it('finalizePhase5aSuccess gates PHASE_5A_COMPLETE and dispatches after saveState', () => {
    const { source, finalize } = readFinalizePhase5aSuccessSource()
    expect(source).toContain("from './phase5aCompletionPolicy.mjs'")
    expect(finalize).toContain('decidePhase5aCompletion')
    expect(finalize.indexOf('await saveState')).toBeGreaterThan(-1)
    expect(finalize.indexOf('await saveState')).toBeLessThan(finalize.indexOf('decidePhase5aCompletion'))
    expect(finalize).toMatch(/if \(completion\.announceComplete\)/)
    expect(finalize).toContain("console.log('PHASE_5A_COMPLETE')")
    expect(finalize).toContain('completion.dispatchNextRound')
    expect(finalize).toContain('Phase5aReviewReturn')
    expect(finalize).not.toContain('formatStructuredHalt')
    expect(finalize).not.toContain('completion.haltReason')
    expect(finalize).not.toMatch(/completeRefactorRepair\([\s\S]*?\)\s*\n\s*console\.log\('PHASE_5A_COMPLETE'\)\s*\n\}/)
  })
})


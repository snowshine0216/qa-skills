import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase6 } from "../../lib/postValidate/postValidatePhase6.mjs"
import { loadState } from "../../lib/workflowState/runStateIO.mjs"
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises'
import { writeProjectionPacket } from "../spineEvidence/fixtures/projectionFixture.mjs"
import { buildFixture, DRAFT_UNSATISFIED_CAPABILITY, DRAFT_SATISFIED_CAPABILITY, DRAFT_NO_ANNOTATIONS, buildFixtureCompatFixture, readPostValidationRecord } from "./fixtures/phase6.mjs"

describe('postValidatePhase6 — fixture capability compatibility (Task 4, C4)', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts and names the unmet fixture capability when no referenced fixture satisfies a scenario requirement', async () => {
    const featureId = 'TEST-6-FIXTURE-COMPAT-UNSATISFIED'
    runDir = await buildFixtureCompatFixture(featureId, DRAFT_UNSATISFIED_CAPABILITY)
    const state = await loadState(featureId, runDir)

    let caught = null
    try {
      await postValidatePhase6(runDir, state)
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase6 must reject an unsatisfied fixture-capability requirement').not.toBeNull()
    expect(caught.message).toContain('phase6 fixture capability compatibility')
    expect(caught.message).toContain('DSH_BasicGrid [row-axis(absent)]')
  })

  it('appends an ok:true entry to the post-validation record when the requirement is satisfied', async () => {
    const featureId = 'TEST-6-FIXTURE-COMPAT-SATISFIED'
    runDir = await buildFixtureCompatFixture(featureId, DRAFT_SATISFIED_CAPABILITY)
    const state = await loadState(featureId, runDir)

    // Other phase6 checks (final layering, e2e minimum, etc.) may still fail
    // against this minimal draft — irrelevant here; only OUR check's own
    // entry in the post-validation record is under test.
    try {
      await postValidatePhase6(runDir, state)
    } catch { /* unrelated checks may legitimately halt this minimal draft */ }

    const record = readPostValidationRecord(runDir, 'phase6')
    const entry = record.validators.find((v) => v.name === 'phase6_fixture_capability_compatibility')
    expect(entry, 'fixture capability compatibility check must be wired into phase6').toBeDefined()
    expect(entry.ok).toBe(true)
    expect(entry.failures).toEqual([])
  })

  it('appends zero fixture-capability checks for a plan with no capability annotations (backward compatible)', async () => {
    const featureId = 'TEST-6-FIXTURE-COMPAT-ZERO-ANNOTATION'
    runDir = await buildFixtureCompatFixture(featureId, DRAFT_NO_ANNOTATIONS)
    const state = await loadState(featureId, runDir)

    try {
      await postValidatePhase6(runDir, state)
    } catch { /* unrelated checks may legitimately halt this minimal draft */ }

    const record = readPostValidationRecord(runDir, 'phase6')
    const entry = record.validators.find((v) => v.name === 'phase6_fixture_capability_compatibility')
    expect(entry, 'a zero-annotation plan must append zero fixture-capability checks').toBeUndefined()
  })
})

it('the actual phase6 refuses malformed projected authority before draft progression', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'phase6-projection-'))
  try {
    await writeProjectionPacket(runDir)
    await writeFile(join(runDir, 'context/spine_obligation_bindings.json'), '{"execution_projection":null}')
    await expect(postValidatePhase6(runDir, { task: { feature_id: 'FIX-1', spine_coverage_contract_version: 1 }, run: {} })).rejects.toThrow(/SPINE_COVERAGE_STALE/)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

it('the actual phase6 runs shared projected coverage and source proof with its other quality gates', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'phase6-projection-valid-'))
  try {
    const packet = await writeProjectionPacket(runDir)
    await mkdir(join(runDir, 'drafts'))
    await writeFile(join(runDir, 'drafts/qa_plan_phase5b_r1.md'), packet.planText)
    await writeFile(join(runDir, 'drafts/qa_plan_phase6_r1.md'), packet.planText)
    await writeFile(join(runDir, 'context/quality_delta_FIX-1.md'), 'No changes.\n')
    await postValidatePhase6(runDir, { task: { feature_id: 'FIX-1', spine_coverage_contract_version: 1 }, run: {} }).catch(() => {})
    const record = JSON.parse(await readFile(join(runDir, 'eval/phase6_post_validation.json'), 'utf8'))
    const spineChecks = record.validators.filter(row => /spine_coverage|strict_source_obligation|api_evidenced/.test(row.name))
    expect(spineChecks.length).toBeGreaterThan(0)
    expect(spineChecks.every(row => row.ok)).toBe(true)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

it('phase6 wording uses complete current proof for exact technical occupancy', async () => {
  const { technicalOccupancyFixture } = await import("../spineEvidence/fixtures/projectionFixture.mjs")
  const runDir = await mkdtemp(join(tmpdir(), 'phase6-technical-quality-'))
  try {
    const packet = await writeProjectionPacket(runDir, { fixture: technicalOccupancyFixture() })
    const { validatePlanSpineCoverage } = await import("../../lib/spineEvidence/planSpineCoverage.mjs")
    expect(validatePlanSpineCoverage({ ...packet, obligationLedger: packet.values.obligations }).status).toBe('pass')
    await mkdir(join(runDir, 'drafts'))
    await writeFile(join(runDir, 'drafts/qa_plan_phase5b_r1.md'), packet.planText)
    await writeFile(join(runDir, 'drafts/qa_plan_phase6_r1.md'), packet.planText)
    await writeFile(join(runDir, 'context/quality_delta_FIX-1.md'), 'No changes.\n')
    await postValidatePhase6(runDir, { task: { feature_id: 'FIX-1', spine_coverage_contract_version: 1 }, run: {} }).catch(() => {})
    const record = JSON.parse(await readFile(join(runDir, 'eval/phase6_post_validation.json'), 'utf8'))
    expect(record.validators.find(row => row.name === 'phase6_executable_steps')).toMatchObject({ ok: true, failures: [] })
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

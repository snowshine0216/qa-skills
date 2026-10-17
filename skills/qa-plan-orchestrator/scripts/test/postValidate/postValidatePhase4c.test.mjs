// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase4c.mjs
// (batch-8, Finding 2 fix). postValidatePhase4c wires
// validateDraftCoveragePreservation into runValidations as the "phase4c
// coverage preservation" check — a scenario present in the phase4a candidate
// but silently missing from the phase4c compressed draft, with no
// coverage_preservation_audit_phase4c_r1.json entry justifying the removal,
// must halt the phase. This is the exact class of bug the reviewer proved
// batch-8's suite couldn't catch: neutralizing this check's `result` to
// `{ ok: true, failures: [] }` must turn this test file red.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase4c } from '../../lib/postValidate/postValidatePhase4c.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'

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

async function buildFixture(featureId, { compressedDraft }) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase4c-coverage-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), TWO_SCENARIOS)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4c_r1.md'), compressedDraft)
  writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), '# Coverage Ledger\n\n## Scenario Mapping Table\n- none\n')
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  const state = await loadState(featureId, runDir)
  return { runDir, state }
}

describe('postValidatePhase4c — coverage preservation is wired to a real halt', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts when phase4c silently drops a phase4a scenario with no audit sidecar entry', async () => {
    const featureId = 'TEST-4C-COVERAGE-DROP'
    ;({ runDir } = await buildFixture(featureId, { compressedDraft: ONE_SCENARIO_SILENTLY_DROPPED }))

    let caught = null
    try {
      await postValidatePhase4c(featureId, runDir, (await loadState(featureId, runDir)))
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase4c must reject a silent scenario drop').not.toBeNull()
    expect(caught.message).toContain('phase4c coverage preservation')
    expect(caught.message).toContain('silent coverage regression detected for prior reviewed scenario')
    expect(caught.message).toContain('scenario beta')
  })

  it('completes cleanly when every phase4a scenario survives into the compressed draft', async () => {
    const featureId = 'TEST-4C-COVERAGE-KEPT'
    ;({ runDir } = await buildFixture(featureId, { compressedDraft: TWO_SCENARIOS }))

    await expect(postValidatePhase4c(featureId, runDir, (await loadState(featureId, runDir)))).resolves.toBeUndefined()
  })
})


import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises'
import { writeProjectionPacket } from '../spineEvidence/fixtures/projectionFixture.mjs'

it('the actual phase4c refuses malformed projected authority before draft progression', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'phase4c-projection-'))
  try {
    await writeProjectionPacket(runDir)
    await writeFile(join(runDir, 'context/spine_obligation_bindings.json'), '{"execution_projection":null}')
    const state = { task: { feature_id: 'FIX-1', spine_coverage_contract_version: 1 }, run: {} }
    await expect(postValidatePhase4c('FIX-1', runDir, state)).rejects.toThrow(/SPINE_COVERAGE_STALE/)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})
it('the actual phase4c uses projected proof while retaining its other quality gates', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'phase4c-projection-valid-'))
  try {
    const packet = await writeProjectionPacket(runDir)
    await mkdir(join(runDir, 'drafts'))
    await writeFile(join(runDir, 'drafts/qa_plan_phase4a_r1.md'), packet.planText)
    await writeFile(join(runDir, 'drafts/qa_plan_phase4c_r1.md'), packet.planText)
    await postValidatePhase4c('FIX-1', runDir, { task: { feature_id: 'FIX-1', spine_coverage_contract_version: 1 }, run: {} }).catch(() => {})
    const record = JSON.parse(await readFile(join(runDir, 'eval/phase4c_post_validation.json'), 'utf8'))
    const spineChecks = record.validators.filter(row => /spine_coverage|strict_source_obligation/.test(row.name))
    expect(spineChecks.length).toBeGreaterThan(0)
    expect(spineChecks.every(row => row.ok)).toBe(true)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

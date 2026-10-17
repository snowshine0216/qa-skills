// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase4b.mjs.
// Drives the real exported function end-to-end against a fixture where the
// wired "phase4b coverage preservation" check legitimately rejects a
// silently-dropped phase4a scenario.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase4b } from '../../lib/postValidate/postValidatePhase4b.mjs'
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

async function buildFixture(featureId, { afterDraft }) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase4b-coverage-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), TWO_SCENARIOS)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), afterDraft)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

describe('postValidatePhase4b — coverage preservation is wired to a real halt', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts when phase4b silently drops a phase4a scenario', async () => {
    const featureId = 'TEST-4B-COVERAGE-DROP'
    runDir = await buildFixture(featureId, { afterDraft: ONE_SCENARIO_SILENTLY_DROPPED })

    let caught = null
    try {
      await postValidatePhase4b(runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase4b must reject a silent scenario drop').not.toBeNull()
    expect(caught.message).toContain('phase4b coverage preservation')
    expect(caught.message).toContain('silent coverage regression detected for prior reviewed scenario')
    expect(caught.message).toContain('scenario beta')
  })
})


it('phase4b wording uses the exact complete current supporting occupancy proof', async () => {
  const { mkdtemp, mkdir, writeFile, readFile, rm } = await import('node:fs/promises')
  const { writeProjectionPacket, technicalOccupancyFixture } = await import('../spineEvidence/fixtures/projectionFixture.mjs')
  const runDir = await mkdtemp(join(tmpdir(), 'phase4b-technical-quality-'))
  try {
    const packet = await writeProjectionPacket(runDir, { fixture: technicalOccupancyFixture() })
    await mkdir(join(runDir, 'drafts'))
    await writeFile(join(runDir, 'drafts/qa_plan_phase4b_r1.md'), packet.planText)
    await writeFile(join(runDir, 'drafts/qa_plan_phase4a_r1.md'), packet.planText)
    const state = { task: { feature_id: 'FIX-1', spine_coverage_contract_version: 1 }, run: {} }
    await postValidatePhase4b(runDir, state).catch(() => {})
    const record = JSON.parse(await readFile(join(runDir, 'eval/phase4b_post_validation.json'), 'utf8'))
    expect(record.validators.find(row => row.name === 'phase4b_executable_steps')).toMatchObject({ ok: true, failures: [] })
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

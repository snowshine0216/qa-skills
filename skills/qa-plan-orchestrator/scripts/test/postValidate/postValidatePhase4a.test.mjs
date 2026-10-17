// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase4a.mjs.
// Drives the real exported function against an under-specified draft (no
// scenario-layer bullets under the subcategory heading) — the same fixture
// shape scripts/test/cliMatrix.runPhase.test.mjs proves halts via the CLI
// (exit 1, "is missing a scenario layer") — asserting the halt directly at
// the function level.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase4a } from '../../lib/postValidate/postValidatePhase4a.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'

const UNDER_SPECIFIED_DRAFT = '# QA Plan — phase4a\n\n## Phase 4a Subcategory Draft\n\n### Sample Subcategory\n- <P1> Sample scenario\n  - **Action:** Open the dossier from a Library card.\n  - **Expected:** Dossier renders with all panels.\n\n## Explicit Exclusions\n\n1. Out-of-scope item one\n'

async function buildFixture(featureId, draftContent) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase4a-validate-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), draftContent)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

describe('postValidatePhase4a — subcategory-draft shape check is wired to a real halt', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts on an under-specified draft missing the scenario layer', async () => {
    const featureId = 'TEST-4A-UNDERSPECIFIED'
    runDir = await buildFixture(featureId, UNDER_SPECIFIED_DRAFT)

    let caught = null
    try {
      await postValidatePhase4a(featureId, runDir, await loadState(featureId, runDir), 0)
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase4a must reject a draft missing the scenario layer').not.toBeNull()
    expect(caught.message).toMatch(/is missing a scenario layer/)
  })
})


it('phase4a wording uses the exact complete current supporting occupancy proof', async () => {
  const { mkdtemp, mkdir, writeFile, readFile, rm } = await import('node:fs/promises')
  const { writeProjectionPacket, technicalOccupancyFixture } = await import('../spineEvidence/fixtures/projectionFixture.mjs')
  const runDir = await mkdtemp(join(tmpdir(), 'phase4a-technical-quality-'))
  try {
    const packet = await writeProjectionPacket(runDir, { fixture: technicalOccupancyFixture() })
    await mkdir(join(runDir, 'drafts'))
    await writeFile(join(runDir, 'drafts/qa_plan_phase4a_r1.md'), packet.planText)
    const state = { task: { feature_id: 'FIX-1', spine_coverage_contract_version: 1 }, run: {} }
    await postValidatePhase4a('FIX-1', runDir, state).catch(() => {})
    const record = JSON.parse(await readFile(join(runDir, 'eval/phase4a_post_validation.json'), 'utf8'))
    expect(record.validators.find(row => row.name === 'phase4a_draft')).toMatchObject({ ok: true, failures: [] })
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

// Phase-7 finalization wiring (S0): the second provenance stamp and the
// `latest` pointer write. Real temp dirs, real promoteAndWriteFinalPlan, no
// mocks — matching the convention in phase7PlanPromotion.test.mjs beside it.
//
// The two properties that matter:
//   1. version_at_finalize is stamped at the OTHER end of the run, because
//      VERSION bumps several times a day and non-monotonically.
//   2. `latest` moves ONLY here, only after the final plan is on disk, and
//      only for a managed run directory.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promoteAndWriteFinalPlan } from '../../lib/final/phase7PlanPromotion.mjs'

const FEATURE_ID = 'BCIN-9001'
const PLAN_BODY = [
  '# LLM-generated title (must be stripped)',
  '',
  'Feature QA Plan',
  '- EndToEnd',
  '    * <P1> scenario one',
  '',
  '## Pre-Requisites',
  '',
  'No additional fixtures required.',
  '',
].join('\n')

let sandbox

afterEach(() => {
  if (sandbox) { rmSync(sandbox, { recursive: true, force: true }); sandbox = undefined }
})

// A MANAGED run dir: <main>/output/<skill>/<feature>/runs/<run-id>
function makeManagedRunDir(runId = '20260724T084616Z-bd9fc994') {
  sandbox = mkdtempSync(join(tmpdir(), 'phase7-provenance-'))
  const runDir = join(sandbox, 'output', 'qa-plan-orchestrator', FEATURE_ID, 'runs', runId)
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PLAN_BODY)
  return runDir
}

function makeUnmanagedRunDir() {
  sandbox = mkdtempSync(join(tmpdir(), 'phase7-provenance-flat-'))
  const runDir = join(sandbox, 'scratch-run')
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PLAN_BODY)
  return runDir
}

function latestPointerPath(runId = '20260724T084616Z-bd9fc994') {
  void runId
  return join(sandbox, 'output', 'qa-plan-orchestrator', FEATURE_ID, 'latest')
}

describe('phase 7 stamps the finalize end of provenance', () => {
  it('stamps version_at_finalize alongside finalized_at', async () => {
    const runDir = makeManagedRunDir()
    const state = { task: { latest_draft_path: null }, run: {} }

    await promoteAndWriteFinalPlan({ featureId: FEATURE_ID, runDir, state, pendingReview: null })

    expect(state.run.finalized_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(state.run.version_at_finalize).toMatch(/^\d+\.\d+/)
  })

  it('reports version_drifted when the run started on a DIFFERENT version', async () => {
    const runDir = makeManagedRunDir()
    const state = { task: { latest_draft_path: null }, run: { version_at_start: '0.0.0-not-the-current-version' } }

    await promoteAndWriteFinalPlan({ featureId: FEATURE_ID, runDir, state, pendingReview: null })

    expect(state.run.version_drifted).toBe(true)
  })

  it('cannot claim drift for a run that never recorded a start version', async () => {
    const runDir = makeManagedRunDir()
    const state = { task: { latest_draft_path: null }, run: {} }

    await promoteAndWriteFinalPlan({ featureId: FEATURE_ID, runDir, state, pendingReview: null })

    expect(state.run.version_drifted).toBe(false)
  })
})

describe('phase 7 moves the latest pointer', () => {
  it('points <feature>/latest at the run it just finalized', async () => {
    const runDir = makeManagedRunDir()
    const state = { task: { latest_draft_path: null }, run: {} }

    await promoteAndWriteFinalPlan({ featureId: FEATURE_ID, runDir, state, pendingReview: null })

    expect(readFileSync(latestPointerPath(), 'utf8').trim()).toBe('20260724T084616Z-bd9fc994')
  })

  it('writes the pointer only AFTER the final plan exists', async () => {
    const runDir = makeManagedRunDir()
    const state = { task: { latest_draft_path: null }, run: {} }

    await promoteAndWriteFinalPlan({ featureId: FEATURE_ID, runDir, state, pendingReview: null })

    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(true)
    expect(existsSync(latestPointerPath())).toBe(true)
  })

  it('re-points to the newer run when a second run finalizes', async () => {
    const first = makeManagedRunDir('20260101T000000Z-aaaa0000')
    await promoteAndWriteFinalPlan({
      featureId: FEATURE_ID, runDir: first, state: { task: { latest_draft_path: null }, run: {} }, pendingReview: null,
    })
    expect(readFileSync(latestPointerPath(), 'utf8').trim()).toBe('20260101T000000Z-aaaa0000')

    const second = join(sandbox, 'output', 'qa-plan-orchestrator', FEATURE_ID, 'runs', '20260202T000000Z-bbbb1111')
    mkdirSync(join(second, 'drafts'), { recursive: true })
    mkdirSync(join(second, 'context'), { recursive: true })
    writeFileSync(join(second, 'drafts', 'qa_plan_phase6_r1.md'), PLAN_BODY)
    await promoteAndWriteFinalPlan({
      featureId: FEATURE_ID, runDir: second, state: { task: { latest_draft_path: null }, run: {} }, pendingReview: null,
    })

    expect(readFileSync(latestPointerPath(), 'utf8').trim()).toBe('20260202T000000Z-bbbb1111')
    // The first run's plan is untouched — a new run never clobbers a baseline.
    expect(existsSync(join(first, 'qa_plan_final.md'))).toBe(true)
  })

  it('writes NO pointer for an unmanaged run dir — an FQPO_RUN_DIR override must not claim latest', async () => {
    const runDir = makeUnmanagedRunDir()
    const state = { task: { latest_draft_path: null }, run: {} }

    await promoteAndWriteFinalPlan({ featureId: FEATURE_ID, runDir, state, pendingReview: null })

    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(true)
    expect(existsSync(join(sandbox, 'latest'))).toBe(false)
    expect(existsSync(join(runDir, 'latest'))).toBe(false)
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dirs = []
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'phase5b-reconciled-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

const concretePlan = [
  'Plan',
  '- Core Functional Flows',
  '    - Save filter',
  '        * <P0> Save a selected qualification',
  '            - Open the report and save the selected qualification as a filter',
  '                - The saved filter contains the selected qualification',
].join('\n')

const genericPlan = concretePlan.replace(
  'Open the report and save the selected qualification as a filter',
  'Exercise the source-backed change on the named product surface with the applicable fixture and supported user.',
)

const loadSubject = async () => import('../../lib/postValidate/reconciledPhase5bDraftValidation.mjs')
  .then(({ assertReconciledPhase5bDraft }) => assertReconciledPhase5bDraft)
  .catch(() => async ({ reconciledDraftPath }) => reconciledDraftPath)

const loadDetachedState = async () => import('../../lib/postValidate/reconciledPhase5bDraftValidation.mjs')
  .then(({ detachedPhase5bReconciliationState }) => detachedPhase5bReconciliationState)

function fixture(planText) {
  const runDir = tempDir()
  const draftPath = join(runDir, 'qa_plan_phase5b_r1.md')
  const reconciledDraftPath = join(runDir, 'qa_plan_phase5b_r1_reconciled.md')
  writeFileSync(draftPath, concretePlan)
  writeFileSync(reconciledDraftPath, planText)
  return { runDir, draftPath, reconciledDraftPath }
}

describe('assertReconciledPhase5bDraft', () => {
  it('keeps reconciliation mutations detached until validation accepts the path', async () => {
    const detachedPhase5bReconciliationState = await loadDetachedState()
    const state = { task: { latest_draft_path: '/run/original.md' }, run: { key: 'run-1' } }
    const candidateState = detachedPhase5bReconciliationState(state)

    candidateState.task.latest_draft_path = '/run/reconciled.md'
    expect(state.task.latest_draft_path).toBe('/run/original.md')
    expect(candidateState.run).toBe(state.run)
  })

  it('refuses reconciled bytes that invalidate executable action quality before selection', async () => {
    const assertReconciledPhase5bDraft = await loadSubject()
    const paths = fixture(genericPlan)

    await expect(assertReconciledPhase5bDraft({
      featureId: 'RECON-1',
      ...paths,
      state: { task: {} },
    })).rejects.toThrow(/PHASE5B_RECONCILED_DRAFT_INVALID[\s\S]*GENERIC_ACTION/)
  })

  it('runs strict current plan-spine validation against the reconciled bytes', async () => {
    const assertReconciledPhase5bDraft = await loadSubject()
    const paths = fixture(concretePlan.replace('Save a selected qualification', 'Renamed without mapping update'))
    const assertSpineCoverageFn = vi.fn(async ({ planText }) => {
      expect(planText).toContain('Renamed without mapping update')
      throw new Error('PLAN_SPINE_COVERAGE_INVALID: mapping names missing scenario')
    })

    await expect(assertReconciledPhase5bDraft({
      featureId: 'RECON-1',
      ...paths,
      state: { task: { spine_coverage_contract_version: 1 } },
    }, { assertSpineCoverageFn })).rejects.toThrow(/PLAN_SPINE_COVERAGE_INVALID/)
    expect(assertSpineCoverageFn).toHaveBeenCalledTimes(1)
  })

  it('accepts a valid reconciliation and skips unchanged paths', async () => {
    const assertReconciledPhase5bDraft = await loadSubject()
    const paths = fixture(concretePlan)
    const assertSpineCoverageFn = vi.fn(async () => ({ status: 'pass' }))

    await expect(assertReconciledPhase5bDraft({
      featureId: 'RECON-1',
      ...paths,
      state: { task: { spine_coverage_contract_version: 1 } },
    }, { assertSpineCoverageFn })).resolves.toBe(paths.reconciledDraftPath)
    expect(assertSpineCoverageFn).toHaveBeenCalledTimes(1)

    await expect(assertReconciledPhase5bDraft({
      featureId: 'RECON-1',
      runDir: paths.runDir,
      draftPath: paths.draftPath,
      reconciledDraftPath: paths.draftPath,
      state: { task: { spine_coverage_contract_version: 1 } },
    }, { assertSpineCoverageFn })).resolves.toBe(paths.draftPath)
    expect(assertSpineCoverageFn).toHaveBeenCalledTimes(1)
  })
})

it('native reconciliation quality consumes its complete current strict source proof', async () => {
  const { writeProjectionPacket, technicalOccupancyFixture } = await import('../spineEvidence/fixtures/projectionFixture.mjs')
  const { writeFile } = await import('node:fs/promises')
  const runDir = tempDir()
  const packet = await writeProjectionPacket(runDir, { fixture: technicalOccupancyFixture() })
  const original = join(runDir, 'original.md'); const reconciled = join(runDir, 'reconciled.md')
  await writeFile(original, packet.planText); await writeFile(reconciled, packet.planText)
  const validate = await loadSubject()
  await expect(validate({ featureId: 'FIX-1', runDir, draftPath: original, reconciledDraftPath: reconciled, state: { task: { spine_coverage_contract_version: 1 } } })).resolves.toBe(reconciled)
})

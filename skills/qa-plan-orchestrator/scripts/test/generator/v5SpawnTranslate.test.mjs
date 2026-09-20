import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  completeAction: vi.fn(),
  assertCurrentPlanSpineCoverage: vi.fn(),
}))

vi.mock('../../../benchmarks/dynamic-template-v5/lib/armExecution.mjs', () => ({
  completeAction: mocks.completeAction,
  dispatchNext: vi.fn(),
}))
vi.mock('../../lib/spineEvidence/planSpineCoverageIo.mjs', () => ({
  assertCurrentPlanSpineCoverage: mocks.assertCurrentPlanSpineCoverage,
}))
vi.mock('../../lib/spineEvidence/spineCoverageReceipt.mjs', () => ({
  verifySpineCoverageReceipt: vi.fn(async () => ({ ok: true, failures: [] })),
}))

import { completeV5Action } from '../../lib/generator/v5SpawnTranslate.mjs'

const dirs = []
afterEach(async () => {
  vi.clearAllMocks()
  while (dirs.length) await rm(dirs.pop(), { recursive: true, force: true })
})

describe('completeV5Action strict ordering', () => {
  it('does not persist V5 completion before strict validation passes', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qpo-v5-order-'))
    dirs.push(runDir)
    await mkdir(join(runDir, 'context'), { recursive: true })
    const output = join(runDir, 'qa_plan_final.md')
    await writeFile(output, 'invalid strict plan')
    await writeFile(join(runDir, 'task.json'), JSON.stringify({
      spine_coverage_contract_version: 1,
      pending_action: { action: 'draft', output_path: output },
    }))
    await writeFile(join(runDir, 'context', 'spine_coverage_receipt.json'), '{}')
    mocks.assertCurrentPlanSpineCoverage.mockRejectedValueOnce(new Error('strict coverage failed'))

    await expect(completeV5Action({ runDir, action: 'draft', requiredFamilies: ['jira'] }))
      .rejects.toThrow('strict coverage failed')
    expect(mocks.completeAction).not.toHaveBeenCalled()
  })
})

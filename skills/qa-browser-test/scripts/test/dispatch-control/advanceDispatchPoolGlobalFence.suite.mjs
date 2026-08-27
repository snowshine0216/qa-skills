import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { advanceDispatchPoolOnDisk } from '../../lib/dispatch-control/advanceDispatchPoolCli.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const empty = () => ({
  commits: [], retries: [], exhausted: [], active: [], termination_required: [],
})

describe('advanceDispatchPoolOnDisk global termination fence', () => {
  it('retains sibling lifecycle results but suppresses every stage resume', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'global-termination-'))
    dirs.push(runDir)
    const termination = {
      status: 'termination_required',
      identity: { kind: 'object', unit_id: 'Obj-A', generation: 1 },
    }
    const resumeStagePools = vi.fn(async () => ({ handled: true, manifest_path: 'forbidden' }))

    const result = await advanceDispatchPoolOnDisk({
      runDir,
      advanceObjectLifecycle: async () => ({ ...empty(), active: ['Obj-A'], termination_required: [termination] }),
      advanceV3Lifecycle: async () => ({ ...empty(), commits: ['valid-v3'], retries: ['retry-v3'] }),
      advanceClassicLifecycle: async () => ({ ...empty(), retries: ['retry-classic'] }),
      resumeStagePools,
    })

    expect(result.object_creation.termination_required).toEqual([termination])
    expect(result.execution_v3.commits).toEqual(['valid-v3'])
    expect(result.execution_v3.retries).toEqual(['retry-v3'])
    expect(result.execution_classic.retries).toEqual(['retry-classic'])
    expect(result.manifest_path).toBeNull()
    expect(resumeStagePools).not.toHaveBeenCalled()
  })
})

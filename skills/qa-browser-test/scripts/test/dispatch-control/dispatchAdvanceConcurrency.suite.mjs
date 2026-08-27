import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { advanceDispatchPoolOnDisk } from '../../lib/dispatch-control/advanceDispatchPoolCli.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const empty = () => ({ commits: [], retries: [], exhausted: [], active: [], termination_required: [] })

describe('dispatch advancement claim', () => {
  it('lets only one concurrent confirmed poll publish the replacement manifest', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'dispatch-claim-'))
    dirs.push(runDir)
    let transitioned = false
    const resume = vi.fn(async ({ objectCreation }) => {
      if (objectCreation.retries.length === 0) return { handled: false, manifest_path: null }
      await new Promise((resolve) => setTimeout(resolve, 20))
      transitioned = true
      return { handled: true, manifest_path: join(runDir, 'replacement.json') }
    })
    const input = {
      runDir,
      advanceObjectLifecycle: async () => transitioned ? empty() : { ...empty(), retries: ['Obj-A'] },
      advanceV3Lifecycle: async () => empty(),
      advanceClassicLifecycle: async () => empty(),
      resumeStagePools: resume,
    }

    const results = await Promise.all([
      advanceDispatchPoolOnDisk(input), advanceDispatchPoolOnDisk(input),
    ])

    expect(results.filter((result) => result.manifest_path?.endsWith('replacement.json'))).toHaveLength(1)
  })
})

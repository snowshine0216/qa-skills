import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { appendFileSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describeSpawn } from '../../../../test-support/spawnResilient.mjs'
import { makeTmp, runMap, seedQpo } from './runSummaryTestSupport.mjs'

let tmp
beforeEach(() => { tmp = makeTmp() })
afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

const readState = (outDir) => JSON.parse(readFileSync(join(outDir, '.qa-artifact-map-run.json'), 'utf8'))

describe('narrative recovery', () => {
  it('redispatches when artifacts change after a narrative was generated', () => {
    const outDir = seedQpo(tmp, 'STALE-1')
    const first = runMap(tmp, outDir)
    expect(first.status, describeSpawn(first)).toBe(0)
    const oldDigest = readState(outDir).input_digest
    writeFileSync(join(outDir, '.qa-artifact-map-narrative.json'), JSON.stringify({
      input_digest: oldDigest,
      root_cause_by_file: {},
      cross_run_observations: [],
      retry_ceiling_flags: [],
    }))
    appendFileSync(join(outDir, 'halt_phase5a.md'), 'new evidence\n')

    const second = runMap(tmp, outDir)
    expect(second.status, describeSpawn(second)).toBe(0)
    expect(second.stdout).toMatch(/SPAWN_MANIFEST:/)
    expect(second.stderr).toMatch(/stale narrative/)
    expect(readState(outDir).input_digest).not.toBe(oldDigest)
    expect(readState(outDir).phases.narrative).toBe('manifest_emitted')
  })

  it('treats truncated narrative JSON as absent and redispatches', () => {
    const outDir = seedQpo(tmp, 'MALFORMED-1')
    const first = runMap(tmp, outDir)
    expect(first.status, describeSpawn(first)).toBe(0)
    writeFileSync(join(outDir, '.qa-artifact-map-narrative.json'), '{')

    const second = runMap(tmp, outDir)
    expect(second.status, describeSpawn(second)).toBe(0)
    expect(second.stdout).toMatch(/SPAWN_MANIFEST:/)
    expect(second.stderr).toMatch(/not parsable JSON/)
    expect(readState(outDir).phases.narrative).toBe('manifest_emitted')
  })
})

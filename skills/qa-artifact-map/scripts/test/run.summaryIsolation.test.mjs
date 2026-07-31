import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { rmSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { describeSpawn } from '../../../../test-support/spawnResilient.mjs'
import { dispatchDir, makeTmp, runMap, seedQbt, seedQpo } from './runSummaryTestSupport.mjs'

let tmp
beforeEach(() => { tmp = makeTmp() })
afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

const manifest = (dir) => join(dir, 'spawn_manifest_qa_artifact_map_summary.json')

describe('summary dispatch scratch isolation', () => {
  it('isolates two targets sharing the same issue key', () => {
    const key = 'SHARED-KEY-1'
    const qpoOut = seedQpo(tmp, key)
    const qbtOut = seedQbt(tmp, key)
    expect(runMap(tmp, qpoOut).status).toBe(0)
    expect(runMap(tmp, qbtOut).status).toBe(0)

    const qpoDir = dispatchDir(tmp, 'qa-plan-orchestrator', key, qpoOut)
    const qbtDir = dispatchDir(tmp, 'qa-browser-test', key, qbtOut)
    expect(qpoDir).not.toBe(qbtDir)
    expect(existsSync(manifest(qpoDir))).toBe(true)
    expect(existsSync(manifest(qbtDir))).toBe(true)
    expect(JSON.parse(readFileSync(manifest(qpoDir), 'utf8')).requests[0].openclaw.args.task).toMatch(/target: "qa-plan-orchestrator"/)
    expect(JSON.parse(readFileSync(manifest(qbtDir), 'utf8')).requests[0].openclaw.args.task).toMatch(/target: "qa-browser-test"/)
  })

  it('isolates same-target folders with the same basename', () => {
    const key = 'SAME-KEY'
    const firstOut = seedQpo(tmp, key, join(tmp, 'custom', 'one'))
    const secondOut = seedQpo(tmp, key, join(tmp, 'custom', 'two'))
    const first = runMap(tmp, firstOut, ['--target', 'qa-plan-orchestrator'])
    const second = runMap(tmp, secondOut, ['--target', 'qa-plan-orchestrator'])
    expect(first.status, describeSpawn(first)).toBe(0)
    expect(second.status, describeSpawn(second)).toBe(0)

    const firstDir = dispatchDir(tmp, 'qa-plan-orchestrator', key, firstOut)
    const secondDir = dispatchDir(tmp, 'qa-plan-orchestrator', key, secondOut)
    expect(firstDir).not.toBe(secondDir)
    expect(existsSync(manifest(firstDir))).toBe(true)
    expect(existsSync(manifest(secondDir))).toBe(true)
  })
})

describe('--no-summary', () => {
  it('renders without state, narrative, or dispatch output', () => {
    const key = 'E2E-NOSUMMARY'
    const outDir = seedQpo(tmp, key)
    const result = runMap(tmp, outDir, ['--no-summary'])
    expect(result.status, describeSpawn(result)).toBe(0)
    expect(result.stdout).not.toMatch(/SPAWN_MANIFEST:/)
    expect(existsSync(join(outDir, `artifact_map_${key}.xlsx`))).toBe(true)
    expect(existsSync(join(outDir, '.qa-artifact-map-run.json'))).toBe(false)
    expect(existsSync(join(tmp, 'output', 'qa-artifact-map'))).toBe(false)
  })
})

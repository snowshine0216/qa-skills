import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { describeSpawn } from '../../../../test-support/spawnResilient.mjs'
import ExcelJS from 'exceljs'
import { dispatchDir, makeTmp, runMap, seedQpo } from './runSummaryTestSupport.mjs'

let tmp

beforeEach(() => { tmp = makeTmp() })
afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

describe('runPhase.mjs two-pass narrative dispatch (via run.sh)', () => {
  it('pass 1 emits a manifest, renders, and records the snapshot digest', () => {
    const key = 'E2E-1'
    const outDir = seedQpo(tmp, key)
    const result = runMap(tmp, outDir)
    expect(result.status, describeSpawn(result)).toBe(0)
    expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)

    const state = JSON.parse(readFileSync(join(outDir, '.qa-artifact-map-run.json'), 'utf8'))
    expect(state.phases.narrative).toBe('manifest_emitted')
    expect(state.input_digest).toMatch(/^[a-f0-9]{64}$/)
    expect(existsSync(join(outDir, `artifact_map_${key}.xlsx`))).toBe(true)

    const scratch = dispatchDir(tmp, 'qa-plan-orchestrator', key, outDir)
    expect(existsSync(join(scratch, 'spawn_manifest_qa_artifact_map_summary.json'))).toBe(true)
    expect(existsSync(join(scratch, '_meta.json'))).toBe(true)
  })

  it('pass 2 merges a matching narrative and excludes its sidecar from the map', async () => {
    const key = 'E2E-2'
    const outDir = seedQpo(tmp, key)
    const first = runMap(tmp, outDir)
    expect(first.status, describeSpawn(first)).toBe(0)
    const statePath = join(outDir, '.qa-artifact-map-run.json')
    const inputDigest = JSON.parse(readFileSync(statePath, 'utf8')).input_digest

    writeFileSync(join(outDir, '.qa-artifact-map-narrative.json'), JSON.stringify({
      input_digest: inputDigest,
      root_cause_by_file: { 'halt_phase5a.md': 'STUB_NARRATIVE_TEXT validator rejected round 1' },
      cross_run_observations: ['STUB_NARRATIVE_TEXT one halt before final landed'],
      retry_ceiling_flags: [],
    }))

    const second = runMap(tmp, outDir)
    expect(second.status, describeSpawn(second)).toBe(0)
    expect(JSON.parse(readFileSync(statePath, 'utf8')).phases.narrative).toBe('complete')

    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.readFile(join(outDir, `artifact_map_${key}.xlsx`))
    const summaryText = workbook.getWorksheet('Run Summary').getSheetValues().flat().join(' ')
    const mapText = workbook.getWorksheet('Artifact Map').getSheetValues().flat().join(' ')
    expect(summaryText).toContain('STUB_NARRATIVE_TEXT')
    expect(mapText).not.toContain('.qa-artifact-map-narrative.json')
  })
})

// Fix A1 (Task 2): quarantine persistence for scenario entries the frozen coverage
// manifest does not recognize as a browser execution unit — extras and later-duplicate
// occurrences from materializeProjection, plus on-disk results referencing an id outside
// the manifest. Append-merge by id, atomic write, no-op on an empty entries list.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { quarantinedScenariosPath, persistQuarantinedScenarios } from '../../lib/unit-commit/quarantineStore.mjs'

describe('quarantinedScenariosPath', () => {
  it('resolves to <runDir>/quarantined_scenarios.json', () => {
    expect(quarantinedScenariosPath('/runs/R1')).toBe(join('/runs/R1', 'quarantined_scenarios.json'))
  })
})

describe('persistQuarantinedScenarios', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-quarantine-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('is a no-op — creates no file — when entries is empty', async () => {
    await persistQuarantinedScenarios(runDir, [])
    expect(existsSync(quarantinedScenariosPath(runDir))).toBe(false)
  })

  it('is a no-op when entries is undefined', async () => {
    await persistQuarantinedScenarios(runDir, undefined)
    expect(existsSync(quarantinedScenariosPath(runDir))).toBe(false)
  })

  it('writes entries to quarantined_scenarios.json when the file does not yet exist', async () => {
    const ghost = { id: 'unit-99', title: 'Ghost scenario', priority: 'P3', status: 'pass' }
    await persistQuarantinedScenarios(runDir, [ghost])
    const onDisk = await readJson(quarantinedScenariosPath(runDir))
    expect(onDisk).toEqual([ghost])
  })

  it('append-merges new entries with an existing quarantine file', async () => {
    const first = { id: 'unit-99', status: 'pass' }
    const second = { id: 'unit-100', status: 'fail' }
    await persistQuarantinedScenarios(runDir, [first])
    await persistQuarantinedScenarios(runDir, [second])
    const onDisk = await readJson(quarantinedScenariosPath(runDir))
    expect(onDisk).toEqual([first, second])
  })

  it('a later write for the same id replaces the earlier one (most-recent evidence wins)', async () => {
    const original = { id: 'unit-99', status: 'pass' }
    const updated = { id: 'unit-99', status: 'fail', reason: 'reprocessed' }
    await persistQuarantinedScenarios(runDir, [original])
    await persistQuarantinedScenarios(runDir, [updated])
    const onDisk = await readJson(quarantinedScenariosPath(runDir))
    expect(onDisk).toEqual([updated])
  })

  it('preserves unrelated pre-existing entries not touched by this write', async () => {
    await writeJson(quarantinedScenariosPath(runDir), [{ id: 'unit-1', status: 'pass' }])
    await persistQuarantinedScenarios(runDir, [{ id: 'unit-2', status: 'fail' }])
    const onDisk = await readJson(quarantinedScenariosPath(runDir))
    expect(onDisk.map((e) => e.id).sort()).toEqual(['unit-1', 'unit-2'])
  })

  it('writes atomically — leaves no stray .tmp file behind', async () => {
    await persistQuarantinedScenarios(runDir, [{ id: 'unit-99', status: 'pass' }])
    const entries = readdirSync(runDir)
    expect(entries.some((name) => name.includes('.tmp'))).toBe(false)
  })
})

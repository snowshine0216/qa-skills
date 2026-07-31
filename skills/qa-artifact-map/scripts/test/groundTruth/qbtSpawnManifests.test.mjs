// skills/qa-artifact-map/scripts/test/groundTruth/qbtSpawnManifests.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { indexSpawnManifestEntries, readSpawnManifestIndex } from '../../lib/groundTruth/qbtSpawnManifests.mjs'

// Fixture JSON mirroring the real openclaw spawn-manifest shape (see CLAUDE.md
// "Spawn Subagent Pattern" — `{ requests: [{ openclaw: { agentName, args: {
// label, task } } }] }`), trimmed from the real spawn_manifest_objects.json /
// spawn_manifest_test_plan.json observed in output/qa-browser-test/BCIN-8324.
const OBJECTS_MANIFEST = {
  requests: [
    { openclaw: { agentName: 'qa-object-creator', args: { label: 'create-object-1-RPT_DerivedElements', task: 'Create RPT_DerivedElements...' } } },
    { openclaw: { agentName: 'qa-object-creator', args: { label: 'create-object-2-RPT_NeverExecuted', task: 'Create RPT_NeverExecuted...' } } },
  ],
}
const TEST_PLAN_MANIFEST = {
  requests: [
    { openclaw: { agentName: 'qa-test-planner', args: { label: 'test-plan-md', task: 'Convert the QA plan...' } } },
  ],
}
const EMPTY_MANIFEST = { requests: [] }

describe('indexSpawnManifestEntries (pure)', () => {
  it('indexes every request across multiple manifest files by label', () => {
    const index = indexSpawnManifestEntries([
      { filename: 'spawn_manifest_objects.json', json: OBJECTS_MANIFEST },
      { filename: 'spawn_manifest_test_plan.json', json: TEST_PLAN_MANIFEST },
    ])
    expect(index.size).toBe(3)
    expect(index.get('create-object-1-RPT_DerivedElements')).toEqual({
      label: 'create-object-1-RPT_DerivedElements',
      agentName: 'qa-object-creator',
      task: 'Create RPT_DerivedElements...',
      manifestFile: 'spawn_manifest_objects.json',
    })
    expect(index.get('test-plan-md').manifestFile).toBe('spawn_manifest_test_plan.json')
  })

  it('handles a manifest with zero requests without throwing', () => {
    expect(() => indexSpawnManifestEntries([{ filename: 'spawn_manifest_user_approval.json', json: EMPTY_MANIFEST }])).not.toThrow()
    const index = indexSpawnManifestEntries([{ filename: 'spawn_manifest_user_approval.json', json: EMPTY_MANIFEST }])
    expect(index.size).toBe(0)
  })

  it('a later manifest file overwrites an earlier one for the same label (last-write-wins)', () => {
    const first = { requests: [{ openclaw: { agentName: 'qa-scenario-executor', args: { label: 'execute-scenario-69', task: 'first batch' } } }] }
    const second = { requests: [{ openclaw: { agentName: 'qa-scenario-executor', args: { label: 'execute-scenario-69', task: 'second batch' } } }] }
    const index = indexSpawnManifestEntries([
      { filename: 'spawn_manifest_exec_batch.json', json: first },
      { filename: 'spawn_manifest_exec_batch.json', json: second },
    ])
    expect(index.get('execute-scenario-69').task).toBe('second batch')
  })

  it('tolerates malformed entries (missing openclaw / args / label) by skipping them', () => {
    const malformed = { requests: [{ notOpenclaw: true }, { openclaw: {} }, { openclaw: { agentName: 'x', args: {} } }] }
    expect(() => indexSpawnManifestEntries([{ filename: 'spawn_manifest_x.json', json: malformed }])).not.toThrow()
    expect(indexSpawnManifestEntries([{ filename: 'spawn_manifest_x.json', json: malformed }]).size).toBe(0)
  })

  it('returns an empty Map for an empty input array', () => {
    expect(indexSpawnManifestEntries([]).size).toBe(0)
  })
})

describe('readSpawnManifestIndex (I/O boundary)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'qbt-spawn-manifests-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('reads every spawn_manifest_*.json in a run dir and ignores unrelated files', async () => {
    writeFileSync(join(dir, 'spawn_manifest_objects.json'), JSON.stringify(OBJECTS_MANIFEST))
    writeFileSync(join(dir, 'spawn_manifest_test_plan.json'), JSON.stringify(TEST_PLAN_MANIFEST))
    writeFileSync(join(dir, 'task.json'), JSON.stringify({ not: 'a manifest' }))
    const index = await readSpawnManifestIndex(dir)
    expect(index.size).toBe(3)
    expect(index.get('create-object-2-RPT_NeverExecuted').agentName).toBe('qa-object-creator')
  })

  it('returns an empty Map (never throws) for a run dir with no spawn manifests', async () => {
    const index = await readSpawnManifestIndex(dir)
    expect(index.size).toBe(0)
  })

  it('returns an empty Map (never throws) for a run dir that does not exist', async () => {
    const index = await readSpawnManifestIndex(join(dir, 'nonexistent'))
    expect(index.size).toBe(0)
  })

  it('does not throw when a spawn manifest file contains invalid JSON', async () => {
    writeFileSync(join(dir, 'spawn_manifest_broken.json'), '{ not valid json')
    const index = await readSpawnManifestIndex(dir)
    expect(index.size).toBe(0)
  })

  it('propagates non-parse read failures', async () => {
    mkdirSync(join(dir, 'spawn_manifest_directory.json'))
    await expect(readSpawnManifestIndex(dir)).rejects.toMatchObject({ code: 'EISDIR' })
  })
})

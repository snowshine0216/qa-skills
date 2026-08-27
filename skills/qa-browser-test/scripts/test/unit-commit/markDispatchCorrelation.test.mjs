import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { markUnitDispatched } from '../../lib/unit-commit/runStageMarkDispatched.mjs'
import { attemptResultPath } from '../../lib/unit-commit/unitContainer.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const noFence = async () => ({ termination_required: [] })

function request(unitId, agentName, outputFile) {
  return {
    generation: 1,
    dispatch: {
      agentName,
      args: { output_file: outputFile },
      env: { QA_BROWSER_UNIT_ID: unitId },
    },
  }
}

function fixture() {
  const runDir = mkdtempSync(join(tmpdir(), 'mark-correlation-'))
  dirs.push(runDir)
  const unitId = 'shared'
  const objectOutput = attemptResultPath(runDir, 'object', unitId, 1)
  const standaloneOutput = join(runDir, 'test-data', 'shared.csv')
  const manifestPath = join(runDir, 'spawn_manifest_objects.json')
  writeFileSync(manifestPath, JSON.stringify({ requests: [
    request(unitId, 'qa-object-creator', objectOutput),
    request(unitId, 'qa-standalone-file-creator', standaloneOutput),
  ] }))
  return { runDir, unitId, objectOutput, standaloneOutput, manifestPath }
}

describe('markUnitDispatched manifest agent correlation', () => {
  it('marks same-name strategy and standalone requests independently by expected agent', async () => {
    const input = fixture()
    await markUnitDispatched({
      ...input, kind: 'object', subagent: 'qa-object-creator', attempt: 1,
      advanceDispatchFences: noFence,
    })
    await markUnitDispatched({
      ...input, kind: 'object', subagent: 'qa-standalone-file-creator', attempt: 1,
      advanceDispatchFences: noFence,
    })

    const events = readFileSync(join(input.runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse)
      .filter((event) => event.kind === 'object_start')
    expect(events.map((event) => [event.unit_kind, event.output_path])).toEqual([
      ['object', input.objectOutput],
      ['standalone_file', input.standaloneOutput],
    ])
  })

  it('rejects a wrong expected agent with a typed correlation error', async () => {
    const input = fixture()
    await expect(markUnitDispatched({
      ...input, kind: 'object', subagent: 'qa-unrelated-agent', attempt: 1,
      advanceDispatchFences: noFence,
    })).rejects.toMatchObject({
      code: 'DISPATCH_MANIFEST_AGENT_MISMATCH',
      message: 'Dispatch subagent qa-unrelated-agent does not match manifest agent qa-object-creator, qa-standalone-file-creator',
    })
  })
})

describe.each([
  ['scenario', 'qa-scenario-executor'],
  ['object', 'qa-object-creator'],
  ['object', 'qa-standalone-file-creator'],
])('missing manifest fence for %s/%s', (kind, subagent) => {
  it('fails closed before cleanup or event bookkeeping', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'mark-missing-manifest-'))
    dirs.push(runDir)
    const clearStagedScreenshots = vi.fn()
    await expect(markUnitDispatched({
      runDir, kind, unitId: 'unit-a', subagent, attempt: 1,
      manifestPath: join(runDir, 'does-not-exist.json'),
      advanceDispatchFences: noFence, clearStagedScreenshots,
    })).rejects.toMatchObject({ code: 'DISPATCH_MANIFEST_NOT_FOUND' })

    expect(clearStagedScreenshots).not.toHaveBeenCalled()
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })
})

describe('missing manifest argument', () => {
  it('is a typed fail-closed error', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'mark-no-manifest-'))
    dirs.push(runDir)
    await expect(markUnitDispatched({
      runDir, kind: 'scenario', unitId: 'unit-a', subagent: 'qa-scenario-executor',
      attempt: 1, advanceDispatchFences: noFence,
    })).rejects.toMatchObject({ code: 'DISPATCH_MANIFEST_REQUIRED' })
  })
})

describe('explicit output manifest correlation', () => {
  it('rejects an empty manifest before cleanup or booking', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'mark-empty-manifest-'))
    dirs.push(runDir)
    const manifestPath = join(runDir, 'spawn_manifest.json')
    writeFileSync(manifestPath, JSON.stringify({ requests: [] }))
    const clearStagedScreenshots = vi.fn()

    await expect(markUnitDispatched({
      runDir, kind: 'scenario', unitId: 'unit-a', subagent: 'qa-scenario-executor',
      attempt: 1, manifestPath, outputPath: attemptResultPath(runDir, 'scenario', 'unit-a', 1),
      advanceDispatchFences: noFence, clearStagedScreenshots,
    })).rejects.toThrow('has no request for unit-a at generation 1')
    expect(clearStagedScreenshots).not.toHaveBeenCalled()
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })

  it('rejects an explicit output path that differs from the exact request', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'mark-output-mismatch-'))
    dirs.push(runDir)
    const expected = attemptResultPath(runDir, 'scenario', 'unit-a', 1)
    const supplied = attemptResultPath(runDir, 'scenario', 'unit-b', 1)
    const manifestPath = join(runDir, 'spawn_manifest.json')
    writeFileSync(manifestPath, JSON.stringify({ requests: [
      request('unit-a', 'qa-scenario-executor', expected),
    ] }))

    await expect(markUnitDispatched({
      runDir, kind: 'scenario', unitId: 'unit-a', subagent: 'qa-scenario-executor',
      attempt: 1, manifestPath, outputPath: supplied, advanceDispatchFences: noFence,
    })).rejects.toMatchObject({ code: 'DISPATCH_MANIFEST_OUTPUT_MISMATCH' })
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })
})

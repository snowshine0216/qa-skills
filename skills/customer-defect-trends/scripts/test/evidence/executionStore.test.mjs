import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listExecutionSources, readExecutionSource } from '../../lib/evidence/executionStore.mjs'
import { normalizeExecutionHistory } from '../../lib/evidence/execution.mjs'
import {
  FEATURE,
  LEGACY_RUN,
  PLAN_SHA,
  SKILL,
  V3_RUN,
  featureRunsRoot,
  writeLegacyRun,
  writeNamedRuns,
  writeSummaryOnlyRun,
  writeV3Run,
} from './fixtures/executionSources.mjs'

const NOW = '2026-09-15T00:00:00.000Z'

function sourceRoot() {
  return mkdtempSync(join(tmpdir(), 'cdt-exec-src-'))
}

function budget(overrides = {}) {
  return { maxRuns: 50, maxFiles: 200, maxBytes: 10_000_000, elapsedMs: 60_000, ...overrides }
}

describe('execution source store', () => {
  it('v2 summary totals cannot manufacture attempts', async () => {
    const root = sourceRoot()
    writeSummaryOnlyRun(root)
    const listed = await listExecutionSources({
      sourceRoot: root, skill: SKILL, featureKey: FEATURE, budget: budget(), now: NOW,
    })
    const source = listed.sources[0]
    const read = await readExecutionSource({
      sourceRoot: root, locator: source.locator, discoveredDigest: source.digest, now: NOW,
    })
    const normalized = normalizeExecutionHistory({ history: read.history })
    expect(read.history.summary ?? read.inventory).toMatchObject({ pass: 7, fail: 1 })
    expect(normalized.discoveredAttempts).toEqual([])
    expect(normalized.status).toBe('unknown')
    expect(listed.receipt.sourceKind).toBe('execution-source')
  })

  it('original v3 journal and legacy attempt files retain source identities', async () => {
    const root = sourceRoot()
    const v3Dir = writeV3Run(root)
    const legacyDir = writeLegacyRun(root)
    const before = {
      v3Manifest: readFileSync(join(v3Dir, 'coverage_execution_manifest.json')),
      legacyResult: readFileSync(join(legacyDir, 'scenarios', 'U', 'attempts', '1', 'result.json')),
    }
    const listed = await listExecutionSources({
      sourceRoot: root, skill: SKILL, featureKey: FEATURE, budget: budget(), now: NOW,
    })
    const v3 = listed.sources.find((row) => row.runFolderId === V3_RUN)
    const legacy = listed.sources.find((row) => row.runFolderId === LEGACY_RUN)
    const v3Read = await readExecutionSource({
      sourceRoot: root, locator: v3.locator, discoveredDigest: v3.digest, now: NOW,
    })
    const legacyRead = await readExecutionSource({
      sourceRoot: root, locator: legacy.locator, discoveredDigest: legacy.digest, now: NOW,
    })
    const v3Norm = normalizeExecutionHistory({ history: v3Read.history })
    const legacyNorm = normalizeExecutionHistory({ history: legacyRead.history })
    expect(v3Read.sourceIdentity.runFolderId).toBe(V3_RUN)
    expect(v3Read.sourceIdentity.runId).toBe(FEATURE)
    expect(v3Read.history.manifest.plan_sha256).toBe(PLAN_SHA)
    expect(v3Norm.discoveredAttempts.some((row) => row.unitId === 'U' || row.scenarioId === 'U')).toBe(true)
    expect(v3Norm.discoveredAttempts.some((row) => (row.checkIds ?? []).includes('C2') || row.checkId === 'C2')).toBe(true)
    expect(legacyRead.sourceIdentity.runFolderId).toBe(LEGACY_RUN)
    expect(legacyNorm.actualAttemptCount).toBe(1)
    expect(legacyNorm.discoveredAttempts[0].locators.length).toBeGreaterThan(1)
    expect(readFileSync(join(v3Dir, 'coverage_execution_manifest.json')).equals(before.v3Manifest)).toBe(true)
    expect(readFileSync(join(legacyDir, 'scenarios', 'U', 'attempts', '1', 'result.json')).equals(before.legacyResult)).toBe(true)
  })

  it('execution source budget reports every inspected and skipped run', async () => {
    const root = sourceRoot()
    const runIds = writeNamedRuns(root, 10)
    let ticks = 0
    const listed = await listExecutionSources({
      sourceRoot: root,
      skill: SKILL,
      featureKey: FEATURE,
      budget: budget({ maxRuns: 2, maxFiles: 5, maxBytes: 4000, elapsedMs: 2 }),
      now: () => {
        ticks += 1
        return `2026-09-15T00:00:0${Math.min(ticks, 9)}.000Z`
      },
      startedAt: '2026-09-15T00:00:00.000Z',
    })
    expect(listed.inspectedRuns.length).toBeLessThanOrEqual(2)
    expect(listed.receipt.scope.complete).toBe(false)
    expect(listed.skippedRuns.length).toBeGreaterThan(0)
    expect(listed.inspectedRuns.length + listed.skippedRuns.length).toBe(runIds.length)
    expect(listed.filesRead).toBeLessThanOrEqual(5)
    expect(listed.bytesRead).toBeLessThanOrEqual(4000)
    expect(listed.receipt.reason === 'max-runs' || listed.receipt.reason === 'max-files'
      || listed.receipt.reason === 'max-bytes' || listed.receipt.reason === 'elapsed-ms').toBe(true)
  })

  it('execution source reader rejects traversal symlink escape and digest drift', async () => {
    const parent = mkdtempSync(join(tmpdir(), 'cdt-exec-parent-'))
    const root = join(parent, 'source')
    mkdirSync(root)
    writeV3Run(root)
    const outside = join(parent, 'outside.json')
    writeFileSync(outside, '{"secret":true}\n')
    const runs = featureRunsRoot(root)
    mkdirSync(join(runs, V3_RUN), { recursive: true })
    symlinkSync(outside, join(runs, V3_RUN, 'escape.json'))
    const traversal = await readExecutionSource({
      sourceRoot: root, locator: '../outside.json', now: NOW,
    }).catch((error) => error)
    const absolute = await readExecutionSource({
      sourceRoot: root, locator: outside, now: NOW,
    }).catch((error) => error)
    const escaped = await readExecutionSource({
      sourceRoot: root,
      locator: join(SKILL, FEATURE, 'runs', V3_RUN, 'escape.json'),
      now: NOW,
    }).catch((error) => error)
    const listed = await listExecutionSources({
      sourceRoot: root, skill: SKILL, featureKey: FEATURE, budget: budget(), now: NOW,
    })
    const v3 = listed.sources.find((row) => row.runFolderId === V3_RUN)
    writeFileSync(join(runs, V3_RUN, 'coverage_execution_manifest.json'), '{"changed":true}\n')
    const drift = await readExecutionSource({
      sourceRoot: root, locator: v3.locator, discoveredDigest: v3.digest, now: NOW,
    }).catch((error) => error)
    const reason = (value) => value?.reason ?? value?.message ?? String(value)
    expect(reason(traversal)).toMatch(/traversal/)
    expect(reason(absolute)).toMatch(/outside-root|absolute/)
    expect(reason(escaped)).toMatch(/outside-root/)
    expect(reason(drift)).toMatch(/source-digest-changed/)
  })

  it('derived v3 attempt zero is not actual execution', async () => {
    const root = sourceRoot()
    writeV3Run(root)
    const listed = await listExecutionSources({
      sourceRoot: root, skill: SKILL, featureKey: FEATURE, budget: budget(), now: NOW,
    })
    const v3 = listed.sources.find((row) => row.runFolderId === V3_RUN)
    const read = await readExecutionSource({
      sourceRoot: root, locator: v3.locator, discoveredDigest: v3.digest, now: NOW,
    })
    const normalized = normalizeExecutionHistory({ history: read.history })
    expect(read.history.journal.events.map((event) => event.attempt)).toEqual([0, 1])
    expect(normalized.events ?? normalized.discoveredAttempts).toHaveLength(2)
    expect(normalized.actualAttemptCount).toBe(1)
    expect(normalized.discoveredAttempts.filter((row) => row.attempt === 0 || row.derivedDisposition === true)).toHaveLength(1)
  })

  it('v3 settled run is not a completed check census', async () => {
    const root = sourceRoot()
    writeV3Run(root, {
      units: [
        { unit_id: 'blocked-u', check_ids: ['C1'], initial_status: 'pending' },
        { unit_id: 'cancelled-u', check_ids: ['C2'], initial_status: 'pending' },
        { unit_id: 'deferred-u', check_ids: ['C3'], initial_status: 'pending' },
      ],
      checks: [{ check_id: 'C1' }, { check_id: 'C2' }, { check_id: 'C3' }],
      events: [
        { unit_id: 'blocked-u', status: 'blocked', attempt: 1, evidence: { observed: 'dep' }, ts: '2025-06-01T10:00:00.000Z' },
        { unit_id: 'cancelled-u', status: 'cancelled', attempt: 1, evidence: null, ts: '2025-06-01T10:00:01.000Z' },
        { unit_id: 'deferred-u', status: 'deferred', attempt: 1, evidence: null, ts: '2025-06-01T10:00:02.000Z' },
      ],
      checkResults: [],
    })
    const listed = await listExecutionSources({
      sourceRoot: root, skill: SKILL, featureKey: FEATURE, budget: budget(), now: NOW,
    })
    const v3 = listed.sources.find((row) => row.runFolderId === V3_RUN)
    const read = await readExecutionSource({
      sourceRoot: root, locator: v3.locator, discoveredDigest: v3.digest, now: NOW,
    })
    const normalized = normalizeExecutionHistory({ history: read.history })
    expect(normalized.source.inventoryStatus).toBe('complete')
    expect(normalized.completedCheckCount).toBe(0)
    expect(normalized.status).toBe('unknown')
  })
})

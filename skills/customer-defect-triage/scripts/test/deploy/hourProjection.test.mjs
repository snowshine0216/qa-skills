import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  latestHourRunId,
  persistResolvedHour,
  readLatestSummaryArchive,
  resolveHourProjection,
} from '../../lib/deploy/hourProjection.mjs'

const hoursRoot = () => mkdtempSync(join(tmpdir(), 'cdt-hour-proj-'))

const writeProjection = (root, runId, body) => {
  const path = join(root, runId, 'projection.json')
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(body)}\n`)
  return path
}

describe('latest hour projection', () => {
  it('picks the latest basename-sortable hour including minute suffixes', () => {
    expect(latestHourRunId([
      'run-2026-08-15T15',
      'scratch',
      'run-2026-08-18T10',
      'run-2026-08-18T09',
      'run-2026-08-18T10-30',
    ])).toBe('run-2026-08-18T10-30')
  })

  it('reads summaryArchive from the latest hour, not a pinned older run', async () => {
    const root = hoursRoot()
    writeProjection(root, 'run-2026-08-15T15', {
      summaryArchive: { '2026-08-15': { view: 'stale' } },
    })
    writeProjection(root, 'run-2026-08-18T10', {
      summaryArchive: { '2026-08-18': { view: 'mid' } },
    })
    const latest = writeProjection(root, 'run-2026-08-18T10-30', {
      summaryArchive: { '2026-08-18': { view: 'End-of-day summary' } },
    })
    mkdirSync(join(root, 'run-2026-08-18T11'), { recursive: true })
    const archive = await readLatestSummaryArchive(root)
    expect(archive).toEqual({ '2026-08-18': { view: 'End-of-day summary' } })
    expect(latest.endsWith('run-2026-08-18T10-30/projection.json')).toBe(true)
  })

  it('returns an empty archive when no hour projections exist', async () => {
    const root = hoursRoot()
    mkdirSync(join(root, 'not-an-hour'), { recursive: true })
    expect(await readLatestSummaryArchive(root)).toEqual({})
    expect(await readLatestSummaryArchive(join(root, 'missing'))).toEqual({})
  })
})

describe('skipped ingest overlay', () => {
  it('reuses the latest hour file when captured is empty and ingested is not', async () => {
    const root = hoursRoot()
    const existing = writeProjection(root, 'run-2026-08-18T10', {
      runId: 'run-2026-08-18T10',
      rows: [{ issueKey: 'BCFR-1' }],
    })
    const built = []
    const resolved = await resolveHourProjection({
      hoursRoot: root,
      captured: new Map(),
      ingested: [{ issueKey: 'BCFR-1' }, { issueKey: 'BCSA-2' }],
      ingestCompleted: false,
      buildProjection: async () => {
        built.push(true)
        throw new Error('overlay missing live bundles: BCFR-1,BCSA-2')
      },
    })
    expect(built).toEqual([])
    expect(resolved.reused).toBe(true)
    expect(resolved.projectionPath).toBe(existing)
    expect(resolved.projection.rows).toEqual([{ issueKey: 'BCFR-1' }])
  })

  it('reuses when ingestCompleted is omitted even if captured is empty', async () => {
    const root = hoursRoot()
    writeProjection(root, 'run-2026-08-18T10', { rows: [{ issueKey: 'BCFR-1' }] })
    const built = []
    const resolved = await resolveHourProjection({
      hoursRoot: root,
      captured: new Map(),
      ingested: [{ issueKey: 'BCFR-1' }],
      buildProjection: async () => {
        built.push(true)
        return { rows: [] }
      },
    })
    expect(built).toEqual([])
    expect(resolved.reused).toBe(true)
  })

  it('builds a complete empty projection after a completed empty ingest', async () => {
    const root = hoursRoot()
    writeProjection(root, 'run-2026-08-18T10', {
      runId: 'run-2026-08-18T10',
      rows: [{ issueKey: 'BCFR-1' }],
    })
    const built = []
    const asOf = '2026-09-15T01:00:06.602Z'
    const resolved = await resolveHourProjection({
      hoursRoot: root,
      captured: new Map(),
      ingested: [],
      ingestCompleted: true,
      buildProjection: async () => {
        built.push(true)
        return {
          rows: [],
          health: { freshness: asOf },
          noProgressEvidence: {
            schemaVersion: 'no-progress-evidence/v1',
            status: 'complete',
            incompleteCount: 0,
            asOf,
          },
        }
      },
    })
    expect(built).toEqual([true])
    expect(resolved.reused).toBe(false)
    expect(resolved.projection.rows).toEqual([])
    expect(resolved.projection.noProgressEvidence).toEqual({
      schemaVersion: 'no-progress-evidence/v1',
      status: 'complete',
      incompleteCount: 0,
      asOf,
    })
  })

  it('persists a rebuilt hour and leaves a reused path untouched', async () => {
    const root = hoursRoot()
    const existing = writeProjection(root, 'run-2026-08-18T10', { rows: [{ issueKey: 'BCFR-1' }] })
    const reused = await persistResolvedHour({
      hoursRoot: root,
      runId: 'run-2026-08-18T10-30',
      resolved: { reused: true, projectionPath: existing, projection: { rows: [] } },
    })
    expect(reused).toBe(existing)
    expect(existsSync(join(root, 'run-2026-08-18T10-30'))).toBe(false)
    const written = await persistResolvedHour({
      hoursRoot: root,
      runId: 'run-2026-08-18T11',
      resolved: { reused: false, projection: { rows: [{ issueKey: 'BCSA-1' }] } },
      ranking: { ranked: 0 },
      rebuild: { fetched: 1 },
    })
    expect(written).toBe(join(root, 'run-2026-08-18T11', 'projection.json'))
    expect(existsSync(written)).toBe(true)
  })

  it('still fails closed when a real ingest is missing live bundles', async () => {
    const root = hoursRoot()
    writeProjection(root, 'run-2026-08-18T10', { rows: [] })
    const captured = new Map([['BCFR-1', { issue: { key: 'BCFR-1' } }]])
    await expect(resolveHourProjection({
      hoursRoot: root,
      captured,
      ingested: [{ issueKey: 'BCFR-1' }, { issueKey: 'BCSA-2' }],
      ingestCompleted: true,
      buildProjection: async () => ({ rows: [] }),
    })).rejects.toThrow('overlay missing live bundles: BCSA-2')
  })

  it('fails closed when reusing with no prior hour file', async () => {
    const root = hoursRoot()
    const built = []
    await expect(resolveHourProjection({
      hoursRoot: root,
      captured: new Map(),
      ingested: [{ issueKey: 'BCFR-1' }],
      ingestCompleted: false,
      buildProjection: async () => {
        built.push(true)
        return { rows: [] }
      },
    })).rejects.toThrow(/no prior hour file/i)
    expect(built).toEqual([])
  })
})


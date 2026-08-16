import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { replayLifecycle } from '../../lib/lifecycle/command.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const loadJson = (name) => JSON.parse(readFileSync(join(here, '..', 'fixtures', name), 'utf8'))
const FORBIDDEN_ROOTS = [
  '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage',
  '/Users/xuyin/.qa-skills',
]
const TIMELINE_CASES = [
  'first-entry', 'exit-reentry', 'unreconstructable-backfill', 'exact-14-day-boundary',
  'weekend-elapsed-time', 'qualifying-progress', 'non-qualifying-fetch', 'non-qualifying-cosmetic',
  'non-qualifying-model', 'non-qualifying-delivery', 'non-qualifying-acknowledgement',
  'four-summary-keys', 'escalated-plus-unscheduled-policy-exception',
  'unscheduled-partial-write-overlay', 'unscheduled-reconciliation', 'recent-assignment',
  'dual-receipt-24h-exit', 'material-delta', 'cosmetic-delta', 'teams-only-hourly',
  'daily-teams-and-feishu', 'post-18-shanghai-carry-forward',
]
const CRASH_CASES = [
  'crash-before-temporary-generation',
  'crash-after-temporary-generation-before-atomic-manifest-swap',
  'stale-fence', 'live-competing-writer', 'dead-lease-recovery', 'uninterrupted-reduction',
]
const SUMMARY_KEYS = [
  'Escalated', 'Unscheduled · AI proposed', 'Unscheduled · Needs human review', 'No progress ≥14 days',
]
const FORBIDDEN_KEYS = new Set(['body', 'commentBody', 'description', 'descriptionText', 'excerpt', 'processed'])

const collectKeys = (value, found = new Set()) => {
  if (Array.isArray(value)) return value.reduce((acc, item) => collectKeys(item, acc), found)
  if (!value || typeof value !== 'object') return found
  return Object.entries(value).reduce((acc, [key, child]) => collectKeys(child, acc.add(key)), found)
}

const stableProjection = (fixture) => ({
  generationId: 'replay-gen-1',
  segmentHighWaterMarks: fixture.segmentHighWaterMarks,
  sourcePolicyVersion: 'customer-defect-source-v2',
  versionBundleId: 'stage-3-replay',
  rows: fixture.summaryKeys.map((key) => ({ category: key })),
  summaries: Object.fromEntries(fixture.summaryKeys.map((key) => [key, { count: 1 }])),
  health: { status: 'ok' },
})

const leaseFor = (crashCase) => {
  const point = crashCase?.crashPoint
  if (point === 'live-competing-writer') {
    return { writerId: 'primary', competitorWriterId: 'competitor', liveCompetitor: true, fence: 2, pid: 100 }
  }
  if (point === 'dead-lease-recovery') return { writerId: 'recovered', fence: 3, pid: 88 }
  if (point === 'stale-fence') return { writerId: 'stale', fence: 1, currentFence: 2, pid: 101 }
  return { writerId: 'solo', fence: 1, pid: 1 }
}

const wellBehavedPublish = async ({ payload, crashCase }) => {
  const point = crashCase?.crashPoint ?? null
  if (point === 'before-temporary-generation' || point === 'after-temporary-generation-before-swap') {
    return { crashed: true, published: false }
  }
  if (point === 'stale-fence') return { published: false, staleFence: true }
  return { published: true, payload, highWaterMarks: payload.segmentHighWaterMarks }
}

const createDeps = ({ hooks, writes, publish = wellBehavedPublish, append } = {}) => {
  const owners = new Map()
  return {
    now: () => '2026-08-13T10:00:00.000Z',
    reduceLifecycle: async ({ fixture }) => {
      hooks.push('reduce')
      return stableProjection(fixture)
    },
    acquireLease: async ({ crashCase }) => {
      hooks.push(['lease', crashCase?.crashPoint ?? 'uninterrupted'])
      return leaseFor(crashCase)
    },
    isProcessAlive: (pid) => {
      hooks.push(['alive', pid])
      return false
    },
    appendJournalSegment: append ?? (async ({ writerId, segment }) => {
      hooks.push(['append', writerId, segment])
      if (owners.has(segment) && owners.get(segment) !== writerId) throw new Error('shared writer rejected')
      owners.set(segment, writerId)
      return { highWaterMark: 1 }
    }),
    publishProjection: async (args) => {
      hooks.push(['publish', args.crashCase?.crashPoint ?? null])
      return publish(args)
    },
    mkdir: async (dir) => { hooks.push(['mkdir', dir]) },
    writeFile: async (path, body) => { writes.push({ path, body }) },
  }
}

const replay = async (overrides = {}) => {
  const outputDir = await mkdtemp(join(tmpdir(), 'lifecycle-replay-'))
  const hooks = []
  const writes = []
  const result = await replayLifecycle({
    fixture: loadJson('multi-generation-timeline.json'),
    crashMatrix: loadJson('projection-crash-matrix.json'),
    outputDir,
    deps: createDeps({ hooks, writes, ...overrides }),
  })
  return { result, hooks, writes, outputDir }
}

describe('lifecycle replay fixtures', () => {
  it('names every required timeline and crash case without bodies or processed booleans', () => {
    const fixture = loadJson('multi-generation-timeline.json')
    const crashMatrix = loadJson('projection-crash-matrix.json')
    const names = fixture.cases.map((item) => item.name)
    const crashNames = crashMatrix.cases.map((item) => item.name)
    const keys = collectKeys(fixture)
    expect(fixture.schemaVersion).toMatch(/multi-generation-timeline/)
    expect(crashMatrix.schemaVersion).toMatch(/projection-crash-matrix/)
    expect(fixture.summaryKeys).toEqual(SUMMARY_KEYS)
    expect(fixture.boundaryMs).toBe(14 * 24 * 60 * 60 * 1000)
    expect(names).toEqual(expect.arrayContaining(TIMELINE_CASES))
    expect(crashNames).toEqual(expect.arrayContaining(CRASH_CASES))
    expect([...keys].filter((key) => FORBIDDEN_KEYS.has(key))).toEqual([])
    expect(fixture.cases.every((item) => Array.isArray(item.processedBy) || (item.issues ?? []).every((row) => Array.isArray(row.processedBy)))).toBe(true)
    expect(fixture.cases.every((item) => Object.hasOwn(item, 'assignment') || (item.issues ?? []).every((row) => Object.hasOwn(row, 'assignment')))).toBe(true)
    const material = fixture.cases.find((item) => item.name === 'material-delta')
    const materialEventId = material.expected.delta.journalEventId
    const materialEvent = Object.values(fixture.journals).flat().find((event) => event.eventId === materialEventId)
    expect(material.issueKey).toBe('BCDA-3018')
    expect(materialEventId).not.toBe('delta-3001-enter')
    expect(materialEvent).toMatchObject({ issueKey: 'BCDA-3018', eventId: materialEventId })
  })
})

describe('replayLifecycle', () => {
  it('compares uninterrupted reduction to each crash/restart path through lease and crash hooks', async () => {
    const { result, hooks, writes, outputDir } = await replay()
    const crashNames = loadJson('projection-crash-matrix.json').cases.map((item) => item.name)
    expect(result).toMatchObject({
      replayMismatchCount: 0, sharedWriterViolationCount: 0, staleFencePublishCount: 0,
    })
    expect(Object.keys(result.projections)).toEqual(expect.arrayContaining(['uninterrupted', ...crashNames]))
    expect(Object.keys(result.highWaterMarks)).toEqual(expect.arrayContaining(['uninterrupted', ...crashNames]))
    expect(Object.values(result.highWaterMarks).every((marks) => marks.lifecycle > 0)).toBe(true)
    expect(hooks).toContain('reduce')
    expect(hooks.some((item) => Array.isArray(item) && item[0] === 'lease')).toBe(true)
    expect(hooks.some((item) => Array.isArray(item) && item[0] === 'publish' && item[1] === 'before-temporary-generation')).toBe(true)
    expect(hooks.some((item) => Array.isArray(item) && item[0] === 'publish' && item[1] === 'recover')).toBe(true)
    expect(hooks.some((item) => Array.isArray(item) && item[0] === 'alive')).toBe(true)
    expect(writes).toEqual([{ path: join(outputDir, 'result.json'), body: expect.stringContaining('"replayMismatchCount": 0') }])
    expect(writes.every((item) => item.path.startsWith(outputDir))).toBe(true)
    expect(writes.every((item) => FORBIDDEN_ROOTS.every((root) => !item.path.startsWith(root)))).toBe(true)
  })

  it('counts a stale-fence publish, shared-writer append, and divergent recovered payload', async () => {
    const { result } = await replay({
      publish: async ({ payload, crashCase }) => {
        if (crashCase?.crashPoint === 'stale-fence') return { published: true, staleFence: true, payload }
        if (crashCase?.crashPoint === 'recover') {
          return { published: true, payload: { ...payload, generationId: 'divergent' }, highWaterMarks: payload.segmentHighWaterMarks }
        }
        return wellBehavedPublish({ payload, crashCase })
      },
      append: async () => ({ highWaterMark: 1 }),
    })
    expect(result.staleFencePublishCount).toBeGreaterThan(0)
    expect(result.sharedWriterViolationCount).toBeGreaterThan(0)
    expect(result.replayMismatchCount).toBeGreaterThan(0)
  })
})

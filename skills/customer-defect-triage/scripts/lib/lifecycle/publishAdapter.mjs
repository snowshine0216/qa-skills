import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { publishedProjection, reduceFixtureProjection } from './fixtureReduce.mjs'

const STREAMS = Object.freeze(['lifecycle', 'progress', 'proposal', 'commands', 'delivery', 'retention'])
const nameOf = (crashCase) => crashCase?.name ?? 'uninterrupted'
const journalRoot = (outputDir) => join(outputDir, 'journals')
const segmentPaths = (outputDir) => STREAMS.map((name) => join(journalRoot(outputDir), `${name}.jsonl`))

const crashHooks = (point) => {
  if (point === 'before-temporary-generation') {
    return { beforeTemporaryGeneration: async () => { throw new Error('crash before temporary generation') } }
  }
  if (point === 'after-temporary-generation-before-swap') {
    return { beforeManifestSwap: async () => { throw new Error('crash before manifest swap') } }
  }
  return {}
}

const leaseFor = (crashCase, pid) => {
  const point = crashCase?.crashPoint
  if (point === 'live-competing-writer') {
    return { writerId: 'serve', competitorWriterId: 'competitor', liveCompetitor: true, fence: 2, pid }
  }
  if (point === 'dead-lease-recovery') {
    return { writerId: 'recovered', fence: 3, pid, previousPid: 999_999 }
  }
  if (point === 'stale-fence') return { writerId: 'stale', fence: 1, currentFence: 2, pid }
  return { writerId: 'serve', fence: 1, pid }
}

const seedJournals = async ({ fixture, outputDir, state, mkdir, appendJournalSegment }) => {
  if (state.segments) return state.segments
  const root = journalRoot(outputDir)
  await mkdir(root, { recursive: true })
  for (const [stream, events] of Object.entries(fixture.journals ?? {})) {
    const path = join(root, `${stream}.jsonl`)
    for (const event of events) await appendJournalSegment({ path, writerId: 'serve', event })
  }
  state.segments = segmentPaths(outputDir)
  return state.segments
}

const publishOnce = async ({ payload, outputDir, crashCase, lease, state, mkdir, publishProjection, pid }) => {
  const point = crashCase?.crashPoint ?? null
  const caseDir = join(outputDir, 'projections', nameOf(crashCase))
  await mkdir(caseDir, { recursive: true })
  try {
    const published = await publishProjection({
      outputDir: caseDir, segments: state.segments, reduce: () => publishedProjection(payload),
      sourcePolicyVersion: payload.sourcePolicyVersion ?? 'customer-defect-source-v2',
      versionBundleId: payload.versionBundleId ?? 'stage-3-replay',
      ownerId: lease?.writerId ?? 'serve', pid: lease?.pid ?? pid,
      ...(point === 'stale-fence' ? { fenceToken: '0' } : {}),
      deps: crashHooks(point),
    })
    return { published: true, payload: published, highWaterMarks: published.segmentHighWaterMarks }
  } catch {
    return point === 'stale-fence' ? { published: false, staleFence: true } : { crashed: true, published: false }
  }
}

export const createLifecycleDeps = ({
  publishProjection, appendJournalSegment, mkdir, writeFile, now, pid = process.pid,
}) => {
  const state = { fixture: null, scratch: null, segments: null }
  const scratchRoot = async () => {
    if (!state.scratch) state.scratch = await mkdtemp(join(tmpdir(), 'lifecycle-replay-'))
    return state.scratch
  }
  return {
    now: now ?? (() => '2026-08-13T10:00:00.000Z'),
    mkdir, writeFile,
    reduceLifecycle: async ({ fixture }) => {
      state.fixture = fixture
      return reduceFixtureProjection(fixture)
    },
    acquireLease: async ({ crashCase }) => leaseFor(crashCase, pid),
    isProcessAlive: (value) => value !== 999_999 && value === pid,
    appendJournalSegment: async ({ writerId, segment, path, event }) => appendJournalSegment({
      path: path ?? join(await scratchRoot(), 'probe', `${segment}.jsonl`),
      writerId, event: event ?? { kind: 'probe' },
    }),
    publishProjection: async (args) => {
      const scratch = await scratchRoot()
      await seedJournals({ fixture: state.fixture, outputDir: scratch, state, mkdir, appendJournalSegment })
      return publishOnce({ ...args, outputDir: scratch, state, mkdir, publishProjection, pid })
    },
  }
}

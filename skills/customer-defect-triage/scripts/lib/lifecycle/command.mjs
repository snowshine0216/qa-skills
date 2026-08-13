import { join } from 'node:path'
import { canonicalJson } from '../canonical-json.mjs'

const UNINTERRUPTED = 'uninterrupted'
const RECOVER = 'recover'
const CRASH_RECOVER = new Set([
  'before-temporary-generation', 'after-temporary-generation-before-swap', 'stale-fence', 'dead-lease-recovery',
])

export const loadDefaultLifecycleDeps = async () => {
  const [generation, publisher, segment, lease, fs] = await Promise.all([
    import('./generation.mjs'), import('../projection/publisher.mjs'),
    import('../journal/segment.mjs'), import('../journal/lease.mjs'), import('node:fs/promises'),
  ])
  return {
    reduceLifecycle: generation.reduceLifecycle, publishProjection: publisher.publishProjection,
    appendJournalSegment: segment.appendJournalSegment, acquireLease: lease.acquireLease,
    isProcessAlive: lease.isProcessAlive, now: () => new Date().toISOString(),
    mkdir: fs.mkdir, writeFile: fs.writeFile,
  }
}

const bytes = (payload) => canonicalJson(payload)
const nameOf = (crashCase) => crashCase?.name ?? UNINTERRUPTED
const reduceNow = (fixture, deps, now) => deps.reduceLifecycle({ fixture, now })

const publish = ({ payload, outputDir, deps, crashCase, lease }) => deps.publishProjection({
  payload, outputDir, crashCase, crashPoint: crashCase?.crashPoint ?? null, lease,
})

const recover = async ({ fixture, outputDir, deps, now, crashCase }) => {
  const payload = await reduceNow(fixture, deps, now)
  return publish({ payload, outputDir, deps, crashCase: { ...crashCase, crashPoint: RECOVER }, lease: { recovered: true } })
}

const leaseIsDead = (crashCase, lease, deps) => {
  if (crashCase?.crashPoint !== 'dead-lease-recovery') return false
  return deps.isProcessAlive ? !deps.isProcessAlive(lease?.pid ?? lease?.previousPid) : true
}

const shouldRecover = (crashCase, first, dead) =>
  Boolean(dead || first?.crashed || first?.staleFence || CRASH_RECOVER.has(crashCase?.crashPoint))

const countStale = (crashCase, lease, first) => {
  const stale = crashCase?.crashPoint === 'stale-fence'
    || (lease?.fence != null && lease?.currentFence != null && lease.fence < lease.currentFence)
  return stale && first?.published ? 1 : 0
}

const countShared = async ({ crashCase, deps, lease }) => {
  if (crashCase?.crashPoint !== 'live-competing-writer' || !lease?.liveCompetitor || !deps.appendJournalSegment) return 0
  await deps.appendJournalSegment({ writerId: lease.writerId, segment: 'lifecycle' })
  try {
    await deps.appendJournalSegment({ writerId: lease.competitorWriterId, segment: 'lifecycle' })
    return 1
  } catch {
    return 0
  }
}

const runUninterrupted = async ({ fixture, outputDir, deps, now }) => {
  const payload = await reduceNow(fixture, deps, now)
  const lease = await deps.acquireLease?.({ crashCase: null }) ?? { writerId: UNINTERRUPTED, fence: 1 }
  const published = await publish({ payload, outputDir, deps, crashCase: null, lease })
  return { payload: published.payload ?? payload, highWaterMarks: published.highWaterMarks ?? payload.segmentHighWaterMarks }
}

const runCrashPath = async ({ fixture, crashCase, outputDir, deps, now }) => {
  const lease = await deps.acquireLease?.({ crashCase }) ?? { writerId: crashCase.name, fence: 1 }
  const dead = leaseIsDead(crashCase, lease, deps)
  const sharedWriterViolationCount = await countShared({ crashCase, deps, lease })
  const payload = await reduceNow(fixture, deps, now)
  const first = await publish({ payload, outputDir, deps, crashCase, lease })
  const finished = shouldRecover(crashCase, first, dead)
    ? await recover({ fixture, outputDir, deps, now, crashCase }) : first
  return {
    payload: finished.payload ?? first.payload ?? payload,
    highWaterMarks: finished.highWaterMarks ?? first.highWaterMarks ?? payload.segmentHighWaterMarks,
    sharedWriterViolationCount, staleFencePublishCount: countStale(crashCase, lease, first),
  }
}

const compareCases = async ({ fixture, crashMatrix, outputDir, deps, now, uninterrupted }) => {
  const seed = { replayMismatchCount: 0, sharedWriterViolationCount: 0, staleFencePublishCount: 0, projections: {}, highWaterMarks: {} }
  return (crashMatrix.cases ?? []).reduce(async (previous, crashCase) => {
    const acc = await previous
    const recovered = await runCrashPath({ fixture, crashCase, outputDir, deps, now })
    const name = nameOf(crashCase)
    return {
      replayMismatchCount: acc.replayMismatchCount + (bytes(uninterrupted.payload) === bytes(recovered.payload) ? 0 : 1),
      sharedWriterViolationCount: acc.sharedWriterViolationCount + recovered.sharedWriterViolationCount,
      staleFencePublishCount: acc.staleFencePublishCount + recovered.staleFencePublishCount,
      projections: { ...acc.projections, [name]: recovered.payload },
      highWaterMarks: { ...acc.highWaterMarks, [name]: recovered.highWaterMarks },
    }
  }, Promise.resolve(seed))
}

const persistResult = async (outputDir, deps, result) => {
  if (!deps.writeFile) return
  if (deps.mkdir) await deps.mkdir(outputDir, { recursive: true })
  await deps.writeFile(join(outputDir, 'result.json'), `${JSON.stringify(result, null, 2)}\n`)
}

export const replayLifecycle = async ({ fixture, crashMatrix, outputDir, deps }) => {
  const now = deps.now()
  const uninterrupted = await runUninterrupted({ fixture, outputDir, deps, now })
  const compared = await compareCases({ fixture, crashMatrix, outputDir, deps, now, uninterrupted })
  const result = {
    replayMismatchCount: compared.replayMismatchCount,
    sharedWriterViolationCount: compared.sharedWriterViolationCount,
    staleFencePublishCount: compared.staleFencePublishCount,
    projections: { [UNINTERRUPTED]: uninterrupted.payload, ...compared.projections },
    highWaterMarks: { [UNINTERRUPTED]: uninterrupted.highWaterMarks, ...compared.highWaterMarks },
  }
  await persistResult(outputDir, deps, result)
  return result
}

import { join } from 'node:path'
import { canonicalJson } from '../canonical-json.mjs'

const UNINTERRUPTED = 'uninterrupted'
const RECOVER = 'recover'
const CRASH_RECOVER = new Set([
  'before-temporary-generation', 'after-temporary-generation-before-swap', 'stale-fence', 'dead-lease-recovery',
])

export const loadDefaultLifecycleDeps = async () => {
  const [publisher, segment, fs, adapter] = await Promise.all([
    import('../projection/publisher.mjs'), import('../journal/segment.mjs'),
    import('node:fs/promises'), import('./publishAdapter.mjs'),
  ])
  return adapter.createLifecycleDeps({
    publishProjection: publisher.publishProjection,
    appendJournalSegment: segment.appendJournalSegment,
    mkdir: fs.mkdir, writeFile: fs.writeFile,
  })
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

const persistDocument = (result) => ({
  schemaVersion: result.schemaVersion, status: result.status,
  candidateCommit: result.candidateCommit, candidateTree: result.candidateTree,
  residualFindingCount: result.residualFindingCount, metrics: result.metrics,
  replayMismatchCount: result.replayMismatchCount,
  sharedWriterViolationCount: result.sharedWriterViolationCount,
  staleFencePublishCount: result.staleFencePublishCount,
  segmentHighWaterMarks: result.segmentHighWaterMarks,
  projectionGeneration: result.projectionGeneration,
  generationCount: result.generationCount,
})

const persistResult = async (outputDir, deps, result) => {
  if (!deps.writeFile) return
  if (deps.mkdir) await deps.mkdir(outputDir, { recursive: true })
  await deps.writeFile(join(outputDir, 'result.json'), `${JSON.stringify(persistDocument(result), null, 2)}\n`)
}

const markArray = (marks) => {
  if (Array.isArray(marks) && marks.length) return marks
  const entries = Object.entries(marks ?? {})
  return entries.length ? entries.map(([stream, mark]) => ({ stream, mark })) : [{ stream: 'lifecycle', mark: 1 }]
}

const replayDocument = (compared, uninterrupted, deps) => {
  const replayMismatchCount = compared.replayMismatchCount
  const sharedWriterViolationCount = compared.sharedWriterViolationCount
  const staleFencePublishCount = compared.staleFencePublishCount
  const residual = replayMismatchCount + sharedWriterViolationCount + staleFencePublishCount
  return {
    schemaVersion: 'customer-defect-triage/stage-3-replay/v1',
    status: residual === 0 ? 'green' : 'red',
    candidateCommit: deps.candidateCommit?.() ?? null,
    candidateTree: deps.candidateTree?.() ?? null,
    residualFindingCount: residual, metrics: {},
    replayMismatchCount, sharedWriterViolationCount, staleFencePublishCount,
    segmentHighWaterMarks: markArray(uninterrupted.highWaterMarks),
    projectionGeneration: uninterrupted.payload?.generationId ?? uninterrupted.payload?.generationCount ?? 'replay',
    generationCount: uninterrupted.payload?.generationCount
      ?? markArray(uninterrupted.highWaterMarks).length,
    projections: { [UNINTERRUPTED]: uninterrupted.payload, ...compared.projections },
    highWaterMarks: { [UNINTERRUPTED]: uninterrupted.highWaterMarks, ...compared.highWaterMarks },
  }
}

export const replayLifecycle = async ({ fixture, crashMatrix, outputDir, deps }) => {
  const now = deps.now()
  const uninterrupted = await runUninterrupted({ fixture, outputDir, deps, now })
  const compared = await compareCases({ fixture, crashMatrix, outputDir, deps, now, uninterrupted })
  const result = replayDocument(compared, uninterrupted, deps)
  await persistResult(outputDir, deps, result)
  return result
}

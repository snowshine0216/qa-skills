import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'
import {
  assertCurrentFence, holdProjectionLease, releaseProjectionLease,
} from '../journal/lease.mjs'
import { snapshotSegment, toHighWaterMark } from '../journal/segment.mjs'
import { guardedPath, withFsDeps } from '../journal/io.mjs'
import { swapManifest, writeGeneration } from './generation.mjs'

const snapshotMarks = async (segments, deps) => {
  const snapshots = []
  for (const path of segments ?? []) snapshots.push(await snapshotSegment(path, deps))
  return snapshots
}

const marksEqual = (left, right) => canonicalJson(left.map(toHighWaterMark))
  === canonicalJson(right.map(toHighWaterMark))

const reduceProjection = (reduce, snapshots, sourcePolicyVersion, versionBundleId) => {
  const records = snapshots.flatMap((item) => item.records)
  const reduced = reduce({
    records,
    events: records.map((record) => record.event),
    segmentHighWaterMarks: snapshots.map(toHighWaterMark),
    sourcePolicyVersion,
    versionBundleId,
  })
  return {
    rows: reduced.rows,
    summaries: reduced.summaries,
    health: reduced.health,
  }
}

export async function publishProjection({
  outputDir, segments, reduce, sourcePolicyVersion, versionBundleId,
  ownerId = 'projection-publisher', pid = process.pid, fenceToken, deps,
} = {}) {
  const io = withFsDeps(deps)
  guardedPath(outputDir, outputDir)
  const lease = await holdProjectionLease({ outputDir, ownerId, pid, fenceToken, deps: io })
  const snapshots = await snapshotMarks(segments, io)
  await io.afterSnapshot({ outputDir, snapshots, lease })
  const payload = reduceProjection(reduce, snapshots, sourcePolicyVersion, versionBundleId)
  const segmentHighWaterMarks = snapshots.map(toHighWaterMark)
  const generationId = sha256(canonicalJson({
    ...payload, segmentHighWaterMarks, sourcePolicyVersion, versionBundleId,
  }))
  await io.beforeTemporaryGeneration({ outputDir, generationId })
  await writeGeneration({ outputDir, generationId, payload, io })
  if (!marksEqual(snapshots, await snapshotMarks(segments, io))) {
    throw new Error('Consumed journal segment changed before publish')
  }
  await assertCurrentFence(outputDir, lease.fenceToken, io)
  await io.beforeManifestSwap({ outputDir, generationId })
  await swapManifest({
    outputDir, generationId, sourcePolicyVersion, versionBundleId, segmentHighWaterMarks, io,
  })
  await releaseProjectionLease({ outputDir, fenceToken: lease.fenceToken, deps: io })
  return Object.freeze({
    generationId,
    segmentHighWaterMarks,
    sourcePolicyVersion,
    versionBundleId,
    rows: payload.rows,
    summaries: payload.summaries,
    health: payload.health,
  })
}

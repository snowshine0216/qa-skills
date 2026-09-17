import { incrementingNow } from '../../../refresh/harness.mjs'
import { adjacentCoverageLookup, exactUnexecutedLookup } from '../../../classification/fixtures/lookup.mjs'
import { KEY, runClassConflictRefresh, stampRca } from '../../../refresh/fixtures/assessment.mjs'

export { KEY as CONFLICT_KEY }

export async function seedReviewedConflict({
  outputRoot,
  now = incrementingNow(),
} = {}) {
  const firstLookup = adjacentCoverageLookup({ complaintKey: KEY })
  const secondLookup = exactUnexecutedLookup({ complaintKey: KEY })
  const first = await runClassConflictRefresh(
    outputRoot,
    now,
    firstLookup,
    'missed-test',
    'Adjacent export coverage omitted the filter permutation.',
  )
  await stampRca(
    outputRoot,
    first.snapshotId,
    'missed-test',
    'Human accepted missed-test.',
    '2026-08-01T00:00:00.000Z',
  )
  return runClassConflictRefresh(
    outputRoot,
    now,
    secondLookup,
    'process-gap',
    'Exact planned scenario was never executed.',
  )
}

import { isSubObjectV1, pageBuildUnits, parseMatrix } from '../test-plan/subObjectV1.mjs'

const exhaustedError = () => ({
  code: 'RETRY_EXHAUSTED',
  detail: 'No valid page output after 3 terminated stalled attempts',
  message: 'The page executor exhausted its managed retry budget.',
})

export function matrixExhaustedResult(manifest, record, completedAt) {
  if (!isSubObjectV1(manifest)) return null
  const page = pageBuildUnits(parseMatrix(manifest))
    .find((unit) => unit.pageId === record.unit_id)
  if (!page) return null
  return {
    page_id: page.pageId,
    status: 'failed',
    objects: page.objects.map((object) => ({
      id: object.id,
      status: 'failed',
      errors: [exhaustedError()],
    })),
    started_at: record.dispatched_at ?? completedAt,
    completed_at: completedAt,
  }
}

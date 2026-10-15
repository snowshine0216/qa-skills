import { reportResources } from '../shared/resources.mjs'

export function monthlyResources(records) {
  const supplied = records.map(record => {
    const report = ['weekly-report', 'monthly-report'].includes(record.kind)
    const inherited = report ? record.snapshot.projection.resources.raw : []
    const review = record.review.reviewResources?.schema === 'q4-resources/v1' ? [record.review.reviewResources] : []
    return { ...record, snapshot: { ...record.snapshot,
      resourceImports: [...(record.snapshot.resourceImports ?? []), ...inherited, ...review] } }
  })
  return reportResources(supplied)
}

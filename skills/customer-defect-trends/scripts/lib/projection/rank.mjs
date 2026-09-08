import { chartRecordsFor } from '../classification/readerState.mjs'
import { splitCounts } from './split.mjs'

const TOP_BARS = 15
const ZERO_LABELED_CAPTION = '0 labeled; unlabeled 100%'
const MULTI_LABEL_CAPTION = 'bar totals may exceed ticket count'

const unlabeledRate = (unlabeled, n) => (n === 0 ? 0 : unlabeled / n)

const tokensOf = (record, field) => [...new Set(record[field])].filter((slug) => slug !== '')

const bag = () => Object.create(null)

const addHolder = (holders, slug, record) =>
  Object.assign(bag(), holders, {
    [slug]: [...(holders[slug] ?? []), record],
  })

const holdersBySlug = (records, field) =>
  records.reduce(
    (acc, record) => tokensOf(record, field).reduce(
      (next, slug) => addHolder(next, slug, record),
      acc,
    ),
    bag(),
  )

const byCountThenSlug = (left, right) =>
  right.count - left.count || left.slug.localeCompare(right.slug)

const rankBars = (records, field) => {
  const holders = holdersBySlug(records, field)
  return Object.keys(holders)
    .map((slug) => ({
      slug,
      count: holders[slug].length,
      splits: splitCounts(holders[slug]),
    }))
    .toSorted(byCountThenSlug)
}

export function projectRanking(records, field) {
  const n = records.length
  const labeled = records.filter((record) => record[field].length > 0).length
  const unlabeled = n - labeled
  const all = rankBars(chartRecordsFor(records, field), field)
  const more = all.slice(TOP_BARS)
  return {
    field,
    labeled,
    unlabeled,
    unlabeledRate: unlabeledRate(unlabeled, n),
    caption: labeled === 0 ? ZERO_LABELED_CAPTION : MULTI_LABEL_CAPTION,
    bars: all.slice(0, TOP_BARS),
    more,
    remainderCount: more.length,
  }
}

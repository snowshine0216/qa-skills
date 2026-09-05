import { indexByKey } from './index.mjs'
import { customerIdentity } from './parse.mjs'
import { projectRanking } from '../projection/rank.mjs'

const ZERO_LABELED_CAPTION = '0 labeled; unlabeled 100%'

const missingIndexRanking = (n) => ({
  field: 'customer',
  labeled: 0,
  unlabeled: n,
  unlabeledRate: n === 0 ? 0 : 1,
  caption: ZERO_LABELED_CAPTION,
  reason: 'index-missing',
  hint: 'index missing; run refresh',
  bars: [],
  more: [],
  remainderCount: 0,
})

const identitiesOf = (entry) => {
  if (!entry) return []
  return [...new Set(entry.customers.map(customerIdentity).filter((slug) => slug !== ''))]
}

const displayLabels = (index) => {
  const labels = new Map()
  for (const entry of index.entries) {
    for (const name of entry.customers) {
      const slug = customerIdentity(name)
      if (slug !== '' && !labels.has(slug)) labels.set(slug, name)
    }
  }
  return labels
}

const withLabel = (bar, labels) => ({
  ...bar,
  label: labels.get(bar.slug) ?? bar.slug,
})

export function projectCustomerRanking(records, index) {
  if (index == null) return missingIndexRanking(records.length)
  const lookup = indexByKey(index)
  const labels = displayLabels(index)
  const virtualRecords = records.map((record) => ({
    ...record,
    customer: identitiesOf(lookup.get(record.key)),
  }))
  const ranking = projectRanking(virtualRecords, 'customer')
  return {
    ...ranking,
    bars: ranking.bars.map((bar) => withLabel(bar, labels)),
    more: ranking.more.map((bar) => withLabel(bar, labels)),
  }
}

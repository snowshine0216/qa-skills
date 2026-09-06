import { indexByKey } from './index.mjs'
import { customerIdentity } from './parse.mjs'
import { previewByKey } from './preview.mjs'
import { jiraUrlFor } from '../http/issueDetail.mjs'
import { membership, toRow } from '../projection/membership.mjs'
import { matchesSplit } from '../projection/split.mjs'

const byKey = (left, right) => left.key.localeCompare(right.key)

const carriesIdentity = (entry, identity) =>
  (entry?.customers ?? []).some((name) => customerIdentity(name) === identity)

export function customerBarKeys(records, index, { identity, split } = {}) {
  const folded = customerIdentity(identity ?? '')
  const lookup = indexByKey(index)
  return records
    .filter((record) => carriesIdentity(lookup.get(record.key), folded))
    .filter((record) => matchesSplit(record, split))
    .toSorted(byKey)
}

const byCountThenLabel = (left, right) =>
  right.count - left.count || left.label.localeCompare(right.label) || left.slug.localeCompare(right.slug)

const tallyKey = (lookup, key, labels, counts) => {
  const entry = lookup.get(key)
  if (!entry) return
  const seen = new Set()
  for (const name of entry.customers) {
    const slug = customerIdentity(name)
    if (slug === '' || seen.has(slug)) continue
    seen.add(slug)
    if (!labels.has(slug)) labels.set(slug, name)
    counts.set(slug, (counts.get(slug) ?? 0) + 1)
  }
}

export function customerRollup(keys, index) {
  if (index == null) return { customers: [], reason: 'index-missing' }
  const lookup = indexByKey(index)
  const labels = new Map()
  const counts = new Map()
  for (const key of keys) tallyKey(lookup, key, labels, counts)
  const customers = [...counts.entries()]
    .map(([slug, count]) => ({ slug, label: labels.get(slug), count }))
    .toSorted(byCountThenLabel)
  return { customers }
}

const isCustomerClick = (click) => click.kind === 'rank' && click.overlay === 'customer'

const customerRows = (records, index, click) =>
  customerBarKeys(records, index, { identity: click.slug, split: click.split }).map(toRow)

const attachPreview = (rows, preview, jiraBrowseBase) => {
  const lookup = previewByKey(preview)
  return rows.map((row) => {
    const entry = lookup.get(row.key)
    return {
      ...row,
      summary: entry?.summary ?? '',
      status: entry?.status ?? '',
      customers: entry?.customers ? [...entry.customers] : [],
      jiraUrl: jiraUrlFor(row.key, jiraBrowseBase),
    }
  })
}

export function bucketWithCustomers({ records, click, index, preview, jiraBrowseBase } = {}) {
  if (click.kind === 'strip') {
    return { forbidden: 'strip', rows: [], customers: [] }
  }
  if (index == null && isCustomerClick(click)) {
    return { rows: [], customers: [], reason: 'index-missing' }
  }
  const raw = isCustomerClick(click)
    ? customerRows(records, index, click)
    : membership(records, click).rows
  const rows = attachPreview(raw, preview, jiraBrowseBase)
  return { rows, ...customerRollup(rows.map((row) => row.key), index) }
}

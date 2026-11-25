// I/O: one release's delivery-feature rows, then the delivery-defect rows of their families
// (SPEC-feature-delivery §2, §4). Jira only through the invoker (jira-read.sh `search` / `changelog`).
// Never throws: a failed population search is an `error` receipt with no rows; a failed changelog,
// family, defect or customer search (T6) makes the receipt `partial`, and (H2) the release's stored rows
// that such a read could not re-emit are carried (carry.mjs), so a partial read never retires or blanks them.
import { erStoryJql, featureJql } from '../../delivery/jql.mjs'
import { deliveryReceiptId } from '../../delivery/sourceIds.mjs'
import { mapLimit } from '../jira/client.mjs'
import { pagedHistories } from '../jira/history.mjs'
import { searchWarnings } from '../jira/receipt.mjs'
import { mergeSearches, searchAll } from '../jira/search.mjs'
import { allComplete, carriedJiraRows, familyKeysWith, historyOf } from './carry.mjs'
import { readCustomers } from './customersRead.mjs'
import { readDefects } from './defectsRead.mjs'
import { childJqls, childKeysOf, FAMILY_FIELDS, familyKeysOf, groupByParent } from './family.mjs'
import { featureRow, POPULATION_FIELDS, populationItems } from './features.mjs'
import { deliveryReceipt } from './receipt.mjs'
import { statusTransitions } from './transitions.mjs'

const CONCURRENCY = 4
const UNREADABLE = 'CHANGELOG_UNREADABLE'

const searchPopulation = async (invoke, release, owners) => {
  const features = await searchAll(invoke, { name: `features@${release}`, jql: featureJql({ release, owners }), fields: [...POPULATION_FIELDS] })
  const stories = await searchAll(invoke, { name: `er-stories@${release}`, jql: erStoryJql({ release, owners }), fields: [...POPULATION_FIELDS] })
  return { features, stories }
}

const searchChunks = async (invoke, name, jqls) =>
  mergeSearches(name, await mapLimit(jqls, CONCURRENCY, (jql) => searchAll(invoke, { name, jql, fields: [...FAMILY_FIELDS] })))

// Children of the features, then children of those children (one more level).
const readFamily = async (invoke, featureKeys) => {
  const children = await searchChunks(invoke, 'family-children', childJqls(featureKeys))
  const childKeys = childKeysOf(featureKeys, groupByParent(children.issues))
  const grandchildren = await searchChunks(invoke, 'family-grandchildren', childJqls(childKeys))
  return { byParent: groupByParent([...children.issues, ...grandchildren.issues]), searches: [children, grandchildren] }
}

const readTransitions = (invoke) => async (key) => {
  const raw = await pagedHistories(invoke, key)
  const transitions = raw.ok ? statusTransitions(raw.histories) : null
  if (transitions) return { key, transitions, reason: null, warning: null }
  return { key, transitions: null, reason: UNREADABLE, warning: { code: 'CHANGELOG_FAILED', key, error: raw.ok ? 'MALFORMED' : raw.code } }
}

const errorOutcome = ({ release, startedAt, error }) => ({
  rows: [], quarantine: [],
  receipt: deliveryReceipt({ sourceId: deliveryReceiptId(release), startedAt, finishedAt: new Date().toISOString(), error }),
  notes: { release, error },
})

const buildRows = ({ items, histories, family, release, readAt, tested, stored }) => items.map(({ issue, kind }, index) => featureRow({
  issue, kind, release, readAt, history: historyOf(histories[index], stored), aiTested: tested.has(issue.key),
  familyKeys: familyKeysWith(issue.key, familyKeysOf(issue.key, family.byParent), stored, allComplete(family.searches)),
}))

const withCarried = ({ featureRows, family, defects, customers, stored }) => {
  const emitted = [...featureRows, ...defects.rows, ...customers.rows]
  const carried = carriedJiraRows({
    stored, emitted, defectsComplete: allComplete([...family.searches, ...defects.searches]), customersComplete: allComplete(customers.searches),
  })
  return { rows: [...emitted, ...carried], carried: carried.length }
}

// tested: Set of feature keys the plan / run lanes worked on; stored: the release's stored delivery rows (H2).
export const readRelease = async (invoke, { release, owners, readAt, tested, stored = [] }) => {
  const startedAt = new Date().toISOString()
  const { features, stories } = await searchPopulation(invoke, release, owners)
  const failed = [features, stories].find((s) => s.status === 'error')
  if (failed) return errorOutcome({ release, startedAt, error: failed.error })
  const { items, quarantine: bad } = populationItems(features.issues, stories.issues)
  const keys = items.map((i) => i.issue.key)
  const family = await readFamily(invoke, keys)
  const histories = await mapLimit(keys, CONCURRENCY, readTransitions(invoke))
  const featureRows = buildRows({ items, histories, family, release, readAt, tested, stored })
  const defects = await readDefects(invoke, { features: featureRows.map((r) => r.facts), release, readAt })
  const customers = await readCustomers(invoke, { features: featureRows.map((r) => r.facts), release, readAt })
  const { rows, carried } = withCarried({ featureRows, family, defects, customers, stored })
  const searches = [features, stories, ...family.searches, ...defects.searches, ...customers.searches]
  const quarantine = [...bad, ...defects.quarantine, ...customers.quarantine, ...searches.flatMap((s) => s.quarantine)]
  const warnings = [...searchWarnings(searches), ...histories.map((h) => h.warning).filter(Boolean)]
  return {
    rows,
    quarantine,
    receipt: deliveryReceipt({ sourceId: deliveryReceiptId(release), startedAt, finishedAt: new Date().toISOString(), itemsRead: rows.length, quarantine, warnings }),
    notes: { release, features: items.filter((i) => i.kind === 'feature').length, erStories: items.filter((i) => i.kind === 'er-story').length, changelogFailures: histories.filter((h) => h.warning).length, carried, ...defects.notes, ...customers.notes },
  }
}

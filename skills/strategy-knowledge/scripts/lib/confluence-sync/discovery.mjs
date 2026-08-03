import { normalizePageRecord } from './pageIdentity.mjs'

const releaseParts = value => String(value ?? '').match(/^(\d{2})[._](\d{2})/i)?.slice(1, 3)
const isRequestedRelease = (title, release) => {
  const actual = releaseParts(title)
  const requested = releaseParts(release)
  return Boolean(actual && requested && actual.join('.') === requested.join('.'))
}

const disposition = (record, source) => {
  if ((source.exclude_page_ids ?? []).map(String).includes(record.page_id)) return 'excluded'
  if (record.restricted) return 'restricted'
  return record.feature_key ? 'eligible' : 'non-feature'
}

const previousById = manifest => new Map((manifest?.pages ?? []).map(page => [String(page.page_id), page]))

export async function collectPaginated(fetchPage) {
  const rows = []
  const seen = new Set()
  let cursor = 0
  while (cursor !== null) {
    if (seen.has(cursor)) throw new Error(`pagination returned repeated cursor ${cursor}`)
    seen.add(cursor)
    const page = await fetchPage(cursor)
    rows.push(...page.rows)
    cursor = page.nextStart
  }
  return rows
}

export function discoverReleasePages({ pages, source, release, previousManifest }) {
  const normalizedPages = pages.map(page => normalizePageRecord(page, source.feature_page_pattern))
  const releasePage = normalizedPages.find(page => (
    new RegExp(source.release_folder_pattern, 'i').test(page.title)
      && isRequestedRelease(page.title, release)
  ))
  if (!releasePage) throw new Error(`Configured release "${release}" was not found`)
  const prior = previousById(previousManifest)
  const records = normalizedPages
    .filter(page => page.parent_id === releasePage.page_id || page.ancestor_ids.includes(releasePage.page_id))
    .filter(page => page.page_id !== releasePage.page_id)
    .map(page => {
      const previous = prior.get(page.page_id)
      return {
        ...page,
        discovery_status: disposition(page, source),
        ...(previous && previous.title !== page.title
          ? { previous_title: previous.title, moved_or_renamed: true }
          : {}),
      }
    })
    .sort((left, right) => left.page_id.localeCompare(right.page_id))
  const currentIds = new Set(records.map(record => record.page_id))
  const tombstones = (previousManifest?.pages ?? [])
    .filter(page => !currentIds.has(String(page.page_id)))
    .map(page => ({ page_id: String(page.page_id), title: page.title, reason: 'missing-or-restricted' }))
    .sort((left, right) => left.page_id.localeCompare(right.page_id))
  return {
    release_page: releasePage,
    records,
    tombstones,
    frozen_discovered_count: records.length,
  }
}

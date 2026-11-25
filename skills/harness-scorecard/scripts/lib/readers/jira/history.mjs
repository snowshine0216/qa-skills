// I/O: changelog per issue (`issue <KEY> status --changelog`, then the paged changelog endpoint
// when the embedded history is truncated) → summarizeHistory. Failures become warnings.
// pagedHistories is shared with the delivery reader (readers/delivery/featuresRead.mjs).
import { mapLimit } from './client.mjs'
import { normalizeHistories, summarizeHistory } from './changelog.mjs'

const CONCURRENCY = 4
const MAX_CHANGELOG_PAGES = 20
const DEFAULT_DONE = ['Done', 'Closed', 'Resolved']

// Done-category status names seen in the searches, plus the usual names. Pure.
export const doneStatusNames = (issues) =>
  new Set([...DEFAULT_DONE, ...issues.filter((i) => i?.fields?.status?.statusCategory?.key === 'done').map((i) => i.fields.status.name)])

export const pagedHistories = async (invoke, key) => {
  const step = async (acc, startAt, page) => {
    if (page >= MAX_CHANGELOG_PAGES) return { ok: false, code: 'CHANGELOG_PAGE_CAP' }
    const result = await invoke(['changelog', key, String(startAt)])
    if (!result.ok) return result
    const values = result.body?.values
    if (!Array.isArray(values)) return { ok: false, code: 'MALFORMED' }
    const all = [...acc, ...values]
    const last = result.body.isLast === true || values.length === 0 || all.length >= (result.body.total ?? 0)
    return last ? { ok: true, histories: all } : step(all, startAt + values.length, page + 1)
  }
  return step([], 0, 0)
}

const rawHistories = async (invoke, key) => {
  const result = await invoke(['issue', key, 'status', '--changelog'])
  if (!result.ok) return result
  const changelog = result.body?.changelog
  if (!changelog || !Array.isArray(changelog.histories)) return { ok: false, code: 'MALFORMED' }
  const truncated = Number.isInteger(changelog.total) && changelog.total > changelog.histories.length
  return truncated ? pagedHistories(invoke, key) : { ok: true, histories: changelog.histories }
}

const readOne = (invoke, doneNames) => async (key) => {
  const raw = await rawHistories(invoke, key)
  if (!raw.ok && raw.code !== 'MALFORMED') return { key, history: null, warning: { code: 'CHANGELOG_FAILED', key, error: raw.code } }
  const histories = raw.ok ? normalizeHistories(raw.histories) : null
  if (!histories) return { key, history: null, quarantine: { ref: `jira:${key}`, reason: 'MALFORMED_CHANGELOG', detail: null } }
  return { key, history: summarizeHistory(histories, doneNames) }
}

export const readHistories = async (invoke, keys, doneNames) => {
  const results = await mapLimit(keys, CONCURRENCY, readOne(invoke, doneNames))
  return {
    byKey: new Map(results.filter((r) => r.history).map((r) => [r.key, r.history])),
    warnings: results.map((r) => r.warning).filter(Boolean),
    quarantine: results.map((r) => r.quarantine).filter(Boolean),
  }
}

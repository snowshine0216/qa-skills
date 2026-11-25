// I/O: the delivery-causation rows (SPEC-feature-delivery §5.3 method 1). Reads every
// <data root>/output/customer-defect-analysis/<KEY>/analysis/causation.json, keeps the validated ones
// (causation.mjs), and reads each introducing PR's title once: read-only `gh pr view <n> -R <repo> --json
// title,number,url` (core API, at most 4 at once), cached in delivery-pr-titles.json. Never throws:
// - no customer-defect-analysis folder → no rows and no receipt (nothing to retire);
// - an unreadable or invalid file (S1: foreign-repo too) is counted in notes by reason and gives no row;
// - a failed title read is one GITHUB_TITLE_FAILED warning (receipt partial); the row keeps no keys.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { callJson, mapLimit } from '../github/fetch.mjs'
import { titleArgs } from '../github/queries.mjs'
import { KEY_RE } from '../jira/query.mjs'
import { CAUSATION_RECEIPT, causationRow, validateCausation } from './causation.mjs'
import { deliveryReceipt } from './receipt.mjs'
import { cachedTitle, loadTitleCache, saveTitleCache, titleRef, withTitles } from './titleCache.mjs'

export const TITLE_CONCURRENCY = 4
const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })

const causationFiles = (root) => readdirSync(root).filter((name) => KEY_RE.test(name)).sort(byKey)
  .map((defectKey) => ({ defectKey, path: join(root, defectKey, 'analysis', 'causation.json') }))
  .filter((f) => existsSync(f.path))

const parseFile = (owners) => ({ defectKey, path }) => {
  try {
    return { defectKey, causation: validateCausation(JSON.parse(readFileSync(path, 'utf8')), owners), fileDay: statSync(path).mtime.toISOString().slice(0, 10) }
  } catch {
    return { defectKey, causation: { ok: false, reason: 'unreadable' }, fileDay: null }
  }
}

const countBy = (values) => values.reduce((acc, v) => ({ ...acc, [v]: (acc[v] ?? 0) + 1 }), {})

const readTitle = (run) => async (pr) => {
  const result = await callJson(run, titleArgs(pr), `pr-title:${titleRef(pr)}`)
  const title = result.ok && typeof result.value?.title === 'string' ? result.value.title : null
  return { ref: titleRef(pr), title, error: title === null ? (result.issue?.detail ?? result.issue?.reason ?? 'MALFORMED_TITLE') : null }
}

// prs: [{ repo, number }] → { titles: Map ref → title | null, read: Map (fresh successes), failed: [{ ref, error }], fromCache }
const readTitles = async (run, prs, cache) => {
  const unique = [...new Map(prs.map((pr) => [titleRef(pr), pr])).values()]
  const cached = unique.filter((pr) => cachedTitle(cache, pr) !== null)
  const results = await mapLimit(unique.filter((pr) => cachedTitle(cache, pr) === null), TITLE_CONCURRENCY, readTitle(run))
  const read = new Map(results.filter((r) => r.title !== null).map((r) => [r.ref, r.title]))
  const titles = new Map([...cached.map((pr) => [titleRef(pr), cachedTitle(cache, pr)]), ...results.map((r) => [r.ref, r.title])])
  return { titles, read, failed: results.filter((r) => r.title === null), fromCache: cached.length }
}

const titleWarnings = (failed) => (failed.length ? [{ code: 'GITHUB_TITLE_FAILED', prs: failed.length, error: failed[0].error }] : [])

// root: <data root>/output/customer-defect-analysis; owners: the configured githubOwners (S1: any other
// owner is 'foreign-repo', never read); run: the gh runner; titleCachePath: null = no cache.
export const readCausations = async ({ root, owners, run, readAt, titleCachePath = null }) => {
  if (!existsSync(root)) return { rows: [], receipt: null, notes: { files: 0, missing: true } }
  const startedAt = new Date().toISOString()
  const parsed = causationFiles(root).map(parseFile(owners))
  const valid = parsed.filter((p) => p.causation.ok)
  const cache = loadTitleCache(titleCachePath)
  const { titles, read, failed, fromCache } = await readTitles(run, valid.map((p) => p.causation.introducing), cache)
  if (titleCachePath && read.size) saveTitleCache(titleCachePath, withTitles(cache, read, readAt))
  const rows = valid.map((p) => causationRow({ defectKey: p.defectKey, causation: p.causation, title: titles.get(titleRef(p.causation.introducing)), readAt, fileDay: p.fileDay }))
  return {
    rows,
    receipt: deliveryReceipt({ sourceId: CAUSATION_RECEIPT, startedAt, finishedAt: new Date().toISOString(), itemsRead: rows.length, warnings: titleWarnings(failed) }),
    notes: {
      files: parsed.length, valid: valid.length, titlesRead: read.size, titlesFromCache: fromCache, titlesFailed: failed.length,
      invalid: countBy(parsed.filter((p) => !p.causation.ok).map((p) => p.causation.reason)),
    },
  }
}

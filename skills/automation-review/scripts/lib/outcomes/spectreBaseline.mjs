// Spectre baseline facts for an IMAGE call (SPEC-outcomes "Baseline updated", T22b). Pure.
// shotRefOf: a shot URL (http://host/projects/<p>/suites/<s>/runs/<n>#test_<id>) → its parts.
// shotRowFacts: the saved run page's test_<id> row → { name, browser, size } (the deployed markup
// prints "Browser: …" and "Size: …" lines, upstream Spectre one "browser, size" line).
// baselineKeyOf: Spectre's Test#create_key, parameterize("<project> <suite> <name> <browser> <size>").
// baselineShotOf: the GET /baselines/<key>.json record → one shot of the clearance value.baseline.
import { MAX_BASELINE_SHOTS, baselineUpdatedOf } from '../../../../../lib/qa-review/index.mjs'

const SHOT_URL = /^(https?:\/\/[^/\s]+)\/projects\/([^/\s#?]+)\/suites\/([^/\s#?]+)\/runs\/(\d+)#test_(\d+)$/

/** Rails String#parameterize: ASCII, runs of other characters → '-', trimmed, lower case. */
export const parameterize = (text) => String(text ?? '')
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9\-_]+/gi, '-').replace(/-{2,}/g, '-').replace(/^-|-$/g, '')
  .toLowerCase()

/** { origin, project, suite, run, testId } or null. */
export const shotRefOf = (url) => {
  const m = typeof url === 'string' ? SHOT_URL.exec(url) : null
  return m ? { origin: m[1], project: m[2], suite: m[3], run: Number(m[4]), testId: Number(m[5]) } : null
}

const ENTITIES = Object.freeze({ '&amp;': '&', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>' })
const text = (html) => String(html).replace(/<[^>]*>/g, '').replace(/&(?:amp|quot|#39|lt|gt);/g, (e) => ENTITIES[e]).replace(/\s+/g, ' ').trim()

const rowOf = (html, testId) => new RegExp(`<tr\\b[^>]*\\bid="test_${testId}"[^>]*>([\\s\\S]*?)</tr>`, 'i').exec(String(html ?? ''))?.[1] ?? null

const smalls = (row) => [...row.matchAll(/<small\b[^>]*>([\s\S]*?)<\/small>/gi)].map((m) => text(m[1]))

const browserAndSize = (lines) => {
  const browser = lines.find((l) => l.startsWith('Browser:'))
  const size = lines.find((l) => l.startsWith('Size:'))
  if (browser && size) return { browser: browser.slice(8).trim(), size: size.slice(5).trim() }
  const pair = /^(.+), (.+)$/.exec(lines[0] ?? '')
  return pair ? { browser: pair[1].trim(), size: pair[2].trim() } : null
}

/** The row's { name, browser, size }, or null when the row or a part is missing. */
export const shotRowFacts = (html, testId) => {
  const row = html == null ? null : rowOf(html, testId)
  const name = row ? /<span\b[^>]*class="test__name"[^>]*>([\s\S]*?)<\/span>/i.exec(row) : null
  const rest = row ? browserAndSize(smalls(row)) : null
  if (!name || !rest || text(name[1]) === '' || !rest.browser || !rest.size) return null
  return { name: text(name[1]), ...rest }
}

/** The Spectre baseline key, or null without row facts. */
export const baselineKeyOf = (ref, facts) =>
  (ref && facts ? parameterize(`${ref.project} ${ref.suite} ${facts.name} ${facts.browser} ${facts.size}`) : null)

export const baselineUrlOf = (ref, key) => `${ref.origin}/baselines/${encodeURIComponent(key)}.json`

const isTestId = (v) => Number.isInteger(v) && v > 0
const seconds = (iso) => (typeof iso === 'string' && !Number.isNaN(Date.parse(iso)) ? new Date(Date.parse(iso)).toISOString().replace(/\.\d{3}Z$/, 'Z') : null)

/** One shot: the failing test id, the key and what the baseline record says (nulls when not read). */
export const baselineShotOf = (failTestId, key, record) => {
  const baselineTestId = isTestId(record?.test_id) ? record.test_id : null
  return { key: key ?? null, failTestId, baselineTestId, baselineUpdatedAt: baselineTestId ? seconds(record.updated_at) : null }
}

/** The clearance value.baseline for these shots. */
export const baselineValueOf = (shots) => ({ updated: baselineUpdatedOf(shots), shots })

/** A case's spectre-run evidence: [{ url, path }], distinct by URL, at most MAX_BASELINE_SHOTS. */
export const shotEntriesOf = (kase) => (kase?.evidence ?? [])
  .filter((e) => e.kind === 'spectre-run' && typeof e.url === 'string')
  .filter((e, i, all) => all.findIndex((x) => x.url === e.url) === i)
  .slice(0, MAX_BASELINE_SHOTS)
  .map((e) => ({ url: e.url, path: e.path ?? null }))

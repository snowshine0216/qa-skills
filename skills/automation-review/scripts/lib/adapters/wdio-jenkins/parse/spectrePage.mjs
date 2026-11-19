// Spectre run page → the baseline, test and diff image URLs of one test. Pure.
// Inside `<tr id="test_<id>">`, the first three distinct /media/ hrefs (in page order:
// baseline, test, diff). Fallback (the Grok script's): the nearest hrefs after
// `test_<id>` within 8 KB. Only hrefs on the run page's own host are kept.

export const SHOT_ROLES = Object.freeze(['baseline', 'test', 'diff'])
export const NEARBY_BYTES = 8 * 1024

const HREF = /(?:href|src)="((?:https?:\/\/[^"/\s]+)?\/media\/[^"\s]+)"/g
const ENTITIES = Object.freeze({ '&amp;': '&', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>' })
const decode = (s) => s.replace(/&(?:amp|quot|#39|lt|gt);/g, (e) => ENTITIES[e])

const distinct = (items) => items.filter((x, i) => items.indexOf(x) === i)
const hrefsIn = (chunk, keep) => distinct([...chunk.matchAll(HREF)].map((m) => decode(m[1])).filter(keep)).slice(0, 3)

const rowOf = (html, testId) => {
  const m = new RegExp(`<tr\\b[^>]*\\bid="test_${testId}"[^>]*>([\\s\\S]*?)</tr>`, 'i').exec(html)
  return m ? m[1] : null
}

// `test_<id>` not followed by another digit (test_1 must not match test_12).
const nearbyOf = (html, testId) => {
  const m = new RegExp(`test_${testId}(?!\\d)`).exec(html)
  return m ? html.slice(m.index, m.index + NEARBY_BYTES) : null
}

/** @returns {{ hrefs: string[], from: 'row'|'nearby'|null }} at most three, distinct */
export const mediaHrefs = (html, testId, keep = () => true) => {
  const text = String(html ?? '')
  const row = rowOf(text, testId)
  const inRow = row === null ? [] : hrefsIn(row, keep)
  if (inRow.length === 3) return { hrefs: inRow, from: 'row' }
  const near = nearbyOf(text, testId)
  if (near === null) return { hrefs: inRow, from: row === null ? null : 'row' }
  const nearby = hrefsIn(near, keep)
  return nearby.length > inRow.length ? { hrefs: nearby, from: 'nearby' } : { hrefs: inRow, from: 'row' }
}

const absolute = (href, base) => {
  try {
    return new URL(href, base)
  } catch {
    return null
  }
}

/** @returns {{ ok: true, urls } | { ok: false, urls, reason }} urls = [{ role, url }] */
export const shotUrls = (html, runUrl, testId) => {
  const host = absolute(runUrl)?.host
  const sameHost = (href) => absolute(href, runUrl)?.host === host
  const { hrefs, from } = mediaHrefs(html, testId, sameHost)
  const urls = hrefs.map((href, i) => ({ role: SHOT_ROLES[i], url: absolute(href, runUrl).href }))
  if (urls.length === 3) return { ok: true, urls }
  const reason = from === null ? `test_${testId} not on the Spectre run page` : `only ${urls.length} of 3 images on the Spectre run page`
  return { ok: false, urls, reason }
}

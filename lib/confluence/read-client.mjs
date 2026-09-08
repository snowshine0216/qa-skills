// Shared Confluence read client (spec §6, plan Task 8): search/list/download
// over native fetch (via fetchWithPolicy) plus the existing `confluence
// export --skip-attachments` CLI path for page Markdown. I/O edge — every
// operation takes a resolved read-config (lib/confluence/read-config.mjs)
// and injectable fetch/spawnSync so callers can test with no network.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, rename, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { basename, dirname } from 'node:path'
import { Readable } from 'node:stream'
import { fetchWithPolicy } from './http.mjs'
import { normalizeExport } from './export-normalize.mjs'
import { pageCompleteness } from './pagination.mjs'

const SEARCH_ROW_CAP = 200
const CHILDREN_ROW_CAP = 500
const ATTACHMENT_ROW_CAP = 500

// Pure: strips the query string before a URL ever reaches an error message
// or log line (CLAUDE.md / spec §11 — never print tokens or full download URLs).
function redactUrl(url) {
  try {
    const parsed = new URL(url)
    return `${parsed.origin}${parsed.pathname}`
  } catch {
    return '[unparsable-url]'
  }
}

// I4 (adversarial review): the shelled-out `confluence` CLI is a separate
// trust boundary — if it ever emits verbose diagnostics on stderr that
// include a request URL (potentially carrying a query-string token), that
// text used to be captured verbatim into the thrown error, then into
// manifest.failures[].message via hydratePageBody's catch block, and
// persisted to `_fetch.json`. Same redaction discipline as `redactUrl`
// above, applied to every URL-shaped substring inside free-form CLI stderr
// text rather than to a single known URL value.
function scrubStderr(text) {
  if (typeof text !== 'string') return text
  return text.replace(/https?:\/\/\S+/g, (match) => redactUrl(match))
}

function buildAuthHeaders(config) {
  if (config.authType === 'bearer') return { Authorization: `Bearer ${config.token}` }
  const basic = Buffer.from(`${config.email}:${config.token}`).toString('base64')
  return { Authorization: `Basic ${basic}` }
}

function buildUrl(config, path, params = {}) {
  const url = new URL(`${config.baseUrl}${config.apiPath}${path}`)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value))
  }
  return url.toString()
}

async function fetchPage({ config, path, params, cap, mapRow, fetchImpl, signal }) {
  const url = buildUrl(config, path, params)
  const response = await fetchWithPolicy(url, { headers: buildAuthHeaders(config), signal, fetchImpl })
  if (!response.ok) {
    throw new Error(`Confluence request failed: ${response.status} ${response.statusText} (${redactUrl(url)})`)
  }
  const body = await response.json()
  const rows = (body.results || []).map(mapRow)
  const completeness = pageCompleteness({ hasMore: Boolean(body?._links?.next), start: Number(params.start || 0), rowCount: rows.length, cap })
  return { rows, ...completeness }
}

function mapSearchRow(row) {
  const content = row.content || row
  return { id: String(content.id), title: content.title, excerpt: row.excerpt ?? '' }
}

function mapPageRow(row) {
  const ancestorIds = (row.ancestors ?? []).map(ancestor => String(ancestor.id))
  return {
    id: String(row.id),
    title: row.title,
    status: row.status ?? null,
    version: row?.version?.number ?? null,
    createdAt: row?.history?.createdDate ?? null,
    updatedAt: row?.version?.when ?? null,
    ancestorIds,
    parentId: ancestorIds.at(-1) ?? null,
    webui: row?._links?.webui ?? null,
  }
}

function mapAttachmentRow(row) {
  return {
    id: String(row.id),
    title: row.title,
    mediaType: row?.metadata?.mediaType ?? row?.extensions?.mediaType ?? null,
    fileSize: row?.extensions?.fileSize ?? null,
    version: row?.version?.number ?? null,
    createdAt: row?.history?.createdDate ?? null,
    updatedAt: row?.version?.when ?? null,
    downloadPath: row?._links?.download ?? null,
  }
}

// searchPages: `cql` is the already-built full query string from
// buildSiblingQueries (spec §5), which embeds `ancestor = <ancestorId>`
// itself. `ancestorId` is accepted for call-site documentation/consistency
// with the other operations but is not re-embedded here.
export async function searchPages({ config, ancestorId: _ancestorId, cql, start = 0, limit = 50, signal, fetchImpl = fetch }) {
  return fetchPage({ config, path: '/content/search', params: { cql, start, limit, expand: 'excerpt' }, cap: SEARCH_ROW_CAP, mapRow: mapSearchRow, fetchImpl, signal })
}

export async function listChildren({ config, pageId, start = 0, limit = 50, signal, fetchImpl = fetch }) {
  const expand = 'version,history,ancestors,space'
  return fetchPage({ config, path: `/content/${pageId}/child/page`, params: { start, limit, expand }, cap: CHILDREN_ROW_CAP, mapRow: mapPageRow, fetchImpl, signal })
}

export async function listAttachments({ config, pageId, start = 0, limit = 50, signal, fetchImpl = fetch }) {
  const expand = 'version,history'
  return fetchPage({ config, path: `/content/${pageId}/child/attachment`, params: { start, limit, expand }, cap: ATTACHMENT_ROW_CAP, mapRow: mapAttachmentRow, fetchImpl, signal })
}

export async function getPage({ config, pageId, version, signal, fetchImpl = fetch }) {
  const expand = 'version,history,ancestors,space'
  const url = buildUrl(config, `/content/${pageId}`, { expand, version })
  const response = await fetchWithPolicy(url, { headers: buildAuthHeaders(config), signal, fetchImpl })
  if (!response.ok) {
    throw new Error(`Confluence request failed: ${response.status} ${response.statusText} (${redactUrl(url)})`)
  }
  return mapPageRow(await response.json())
}

function buildAttachmentDownloadUrl(config, pageId, attachmentId) {
  // Cloud endpoint must include /wiki/rest/api — config.apiPath carries that
  // prefix (spec §6 acceptance criterion 5, the 522 KB XMind 404 fix).
  return `${config.baseUrl}${config.apiPath}/content/${pageId}/child/attachment/${attachmentId}/download`
}

// Streams the response body to a temp file, hashing as it goes, and aborts
// (deleting the partial temp file) the instant the running byte count
// exceeds maxBytes — the mid-stream enforcement half of the size guard.
async function streamResponseToFile(body, tempPath, maxBytes) {
  const hash = createHash('sha256')
  let bytes = 0
  const writeStream = createWriteStream(tempPath)
  try {
    for await (const chunk of Readable.fromWeb(body)) {
      bytes += chunk.length
      if (bytes > maxBytes) throw new Error(`attachment exceeds maxBytes (${maxBytes}) while streaming`)
      hash.update(chunk)
      if (!writeStream.write(chunk)) await once(writeStream, 'drain')
    }
    await new Promise((resolve, reject) => writeStream.end((err) => (err ? reject(err) : resolve())))
  } catch (err) {
    writeStream.destroy()
    throw err
  }
  return { bytes, sha256: hash.digest('hex') }
}

export async function downloadAttachment({ config, pageId, attachment, outputPath, maxBytes, signal, fetchImpl = fetch }) {
  const url = buildAttachmentDownloadUrl(config, pageId, attachment.id)
  const response = await fetchWithPolicy(url, { headers: buildAuthHeaders(config), signal, fetchImpl })
  if (!response.ok) {
    throw new Error(`Confluence attachment download failed: ${response.status} ${response.statusText} (${redactUrl(url)})`)
  }
  const declaredLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new Error(`attachment exceeds maxBytes via Content-Length (${declaredLength} > ${maxBytes})`)
  }
  await mkdir(dirname(outputPath), { recursive: true })
  const tempPath = `${outputPath}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  try {
    const { bytes, sha256 } = await streamResponseToFile(response.body, tempPath, maxBytes)
    await rename(tempPath, outputPath)
    return { outputPath, bytes, sha256 }
  } catch (err) {
    await rm(tempPath, { force: true }).catch(() => {})
    throw err
  }
}

// exportPageMarkdown: existing `confluence export --skip-attachments` CLI
// path (proven page conversion); nested->flat normalization delegated to
// export-normalize.mjs. `confluenceBin` is additive (default 'confluence',
// matching every prior caller byte-for-byte) so the capability-fetch runner
// (plan Item 5.2) can pass env.CONFLUENCE_BIN through to the same binary its
// own `find` step used, without a second code path.
export async function exportPageMarkdown({ pageId, outputPath, signal, spawnSyncFn = spawnSync, timeoutMs = 60_000, confluenceBin = 'confluence' }) {
  const destDir = dirname(outputPath)
  const filename = basename(outputPath)
  await mkdir(destDir, { recursive: true })
  const res = spawnSyncFn(
    confluenceBin,
    ['export', String(pageId), '--dest', destDir, '--file', filename, '--skip-attachments'],
    { encoding: 'utf8', timeout: timeoutMs, signal }
  )
  if (res.error) throw new Error(`confluence export ${pageId} failed: ${scrubStderr(res.error.message) || res.error}`)
  if (res.status !== 0) throw new Error(scrubStderr(res.stderr) || `confluence export ${pageId} exited ${res.status}`)
  const normalized = await normalizeExport({ destDir, filename, flatPath: outputPath, fallbackTitle: String(pageId) })
  if (!normalized) throw new Error(`confluence export ${pageId} reported success but produced no ${filename} (flat or nested)`)
  const content = await readFile(outputPath, 'utf8')
  const sha256 = createHash('sha256').update(content).digest('hex')
  return { pageId: String(pageId), title: normalized.title, outputPath, sha256 }
}

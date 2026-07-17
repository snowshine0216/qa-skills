// Pure helpers for capabilityFetchRunner.mjs (plan Item 5.1/5.2; ADR 0025 §4).
// Split out of the runner so the orchestration file stays readable: everything
// here is a pure function (no I/O, no clock, no subprocess) that the runner
// composes around its three I/O-edge adapters (Confluence, Tavily, HTTP).
import { relative } from 'node:path'

// Pure: first-occurrence-order dedupe, shared by every candidate list below.
function dedupeInOrder(values) {
  const seen = new Set()
  const out = []
  for (const value of values) {
    if (seen.has(value)) continue
    seen.add(value)
    out.push(value)
  }
  return out
}

// Pure: THE page-id selection contract, in exactly one place — 0 candidates
// is "no match" (empty), exactly 1 proceeds, >1 is ambiguous (error). Never
// guesses among candidates, and never ranks them: widening reach must not
// license binding a fuzzy match to real evidence (ADR 0025 §4). Deduped
// first, so the same page returned twice is one hit, not a false ambiguity.
export function classifyPageIdCandidates(ids) {
  const unique = dedupeInOrder(ids || [])
  if (unique.length === 0) return { status: 'empty', pageId: null }
  if (unique.length > 1) return { status: 'error', pageId: null, reason: 'ambiguous', ids: unique }
  return { status: 'ok', pageId: unique[0] }
}

// Pure: classifies STRUCTURED Confluence search rows ({id, title, excerpt} as
// mapped by lib/confluence/read-client.mjs's mapSearchRow) via the shared
// contract above.
//
// Rows, never raw CLI stdout, is the whole point. This lane previously
// text-scanned `confluence search`'s stdout with a blind /\d{5,}/g regex.
// Unlike `find`'s output, a search result carries a free-text EXCERPT, so a
// single unique hit whose excerpt merely mentioned a build number
// ("Supported since build 11060700...") yielded two "ids" and was refused as
// ambiguous — defeating the exact case this adapter exists to serve. Reading
// the id from its own structured field makes that class of bug impossible,
// and removes any dependency on the unpinned confluence-cli's stdout format.
export function selectConfluencePageIdFromRows(rows) {
  const ids = (rows || [])
    .map((row) => String(row?.id ?? '').trim())
    .filter(Boolean)
  return classifyPageIdCandidates(ids)
}

// Pure: CQL literals are double-quoted, so a reference containing a quote or
// backslash must be escaped or it breaks out of the literal. Mirrors the
// escaping in sibling/ranker.mjs's buildSiblingQueries (kept local rather
// than exported across lanes — it is a one-line string escape, and importing
// the sibling ranker here would couple two unrelated retrieval lanes).
function escapeCql(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

// Pure: the capability lane's full-text CQL. `siteSearch ~` is the same
// relevance-ranked full-text operator buildSiblingQueries uses; unlike the
// sibling lane there is no `ancestor` to scope by, since a legacy_reference
// phrase may live anywhere in the wiki.
export function buildCapabilitySearchCql(reference) {
  return `type = page AND siteSearch ~ "${escapeCql(reference)}"`
}

// Pure: extracts the bare-URL result rows Tavily's formatResults() prints —
// each result is rendered as a bolded title line, an indented bare-URL line,
// then an optional indented content-preview line (skills/tavily-search/scripts/search.mjs).
// Matching ONLY lines that are exclusively a URL (after trim) keeps this from
// picking up a URL that happens to appear inside prose in the content preview.
export function parseTavilyResultUrls(markdown) {
  const urls = []
  for (const rawLine of String(markdown ?? '').split('\n')) {
    const line = rawLine.trim()
    if (/^https?:\/\/\S+$/.test(line)) urls.push(line)
  }
  return urls
}

// Pure: deterministic ordering for the HTTP hydration step — same input list
// always yields the same fetch order, so the 10-fetch/50MiB caps land on the
// same URLs run to run instead of depending on Tavily's non-deterministic
// result ordering.
export function dedupeSortUrls(urls) {
  return [...new Set(urls)].sort()
}

// Pure: the runner's own domain-suffix policy layered on top of
// capabilityHttpFetch's per-hop origin allowlist (which only does exact-origin
// matching). `allowSuffixes` is a list of bare hostname suffixes — e.g.
// ['strategy.com'] matches both `strategy.com` and any `*.strategy.com` host,
// including a configured Confluence origin's hostname passed in verbatim.
export function isAllowedCapabilityOrigin(url, allowSuffixes) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:') return false
  const host = parsed.hostname.toLowerCase()
  return (allowSuffixes || []).some((suffix) => {
    const s = String(suffix || '').toLowerCase()
    return Boolean(s) && (host === s || host.endsWith(`.${s}`))
  })
}

// Pure: the shared attempt-row shape, with every optional field defaulted so
// every attempt in the manifest has the exact same key set regardless of which
// adapter produced it.
//
// `reason` / `http_status` / `candidate_page_ids` exist because `status`
// alone is not actionable: a bare `error` collapses "no credentials", "401",
// "host unreachable" and "bad query" into one indistinguishable row, and a
// bare ambiguous `error` hides the very candidates an operator needs in order
// to narrow the reference by hand. Step 9 has to report WHY acquisition
// failed, not just that it did. All three stay null/[] on adapters that have
// nothing to add, preserving the uniform key set.
export function makeAttempt({
  attempt_id,
  tool,
  argv,
  started_at,
  finished_at,
  exit_code = null,
  status,
  reason = null,
  http_status = null,
  query_or_url = null,
  result_urls = [],
  candidate_page_ids = [],
  effective_url = null,
  artifact_id = null,
  artifact = null,
  artifact_sha256 = null,
}) {
  return {
    attempt_id,
    tool,
    argv,
    started_at,
    finished_at,
    exit_code,
    status,
    reason,
    http_status,
    query_or_url,
    result_urls,
    candidate_page_ids,
    effective_url,
    artifact_id,
    artifact,
    artifact_sha256,
  }
}

// Pure: run-relative artifact path — relative to `fetchRoot`, the one
// directory both the runner and the (later) validator share. See the module
// header comment in capabilityFetchRunner.mjs for why this, not `runDir`, is
// the encoding the manifest actually needs.
export function artifactRelativePath(fetchRoot, absolutePath) {
  return relative(fetchRoot, absolutePath)
}

// I/O-free wrapper around an injected spawnSync-shaped `execFile` — see the
// capabilityFetchRunner.mjs module header for why the injectable here is
// synchronous (spawnSync-shaped), not Node's real async child_process.execFile.
// Normalizes both a thrown/`.error`-carrying result and a clean result into one
// shape so adapters never branch on which happened.
export function runSubprocess(execFile, command, args, options) {
  let res
  try {
    res = execFile(command, args, options)
  } catch (err) {
    return { exitCode: null, stdout: '', stderr: '', error: err }
  }
  if (!res) return { exitCode: null, stdout: '', stderr: '', error: new Error('execFile returned no result') }
  return {
    exitCode: res.status ?? null,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    error: res.error || null,
  }
}

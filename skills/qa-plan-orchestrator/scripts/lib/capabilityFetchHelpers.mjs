// Pure helpers for capabilityFetchRunner.mjs (plan Item 5.1/5.2; ADR 0025 §4).
// Split out of the runner so the orchestration file stays readable: everything
// here is a pure function (no I/O, no clock, no subprocess) that the runner
// composes around its three I/O-edge adapters (Confluence, Tavily, HTTP).
import { relative } from 'node:path'

// Pure: matches skills/confluence/scripts/lib/confluence_cli.sh's
// `extract_page_ids` — `grep -Eo '[0-9]{5,}' | awk '!seen[$0]++'` — a 5+ digit
// run, first-occurrence order preserved, deduped. Confluence page ids are
// always 5+ digits in this instance; shorter numeric noise (a year, a version)
// must never be mistaken for a page id.
export function extractPageIds(output) {
  const matches = String(output ?? '').match(/\d{5,}/g) || []
  const seen = new Set()
  const ids = []
  for (const m of matches) {
    if (seen.has(m)) continue
    seen.add(m)
    ids.push(m)
  }
  return ids
}

// Pure: classifies a Confluence `find` result exactly like
// find_page_id_by_title's case statement — 0 ids is "no match" (empty), 1 id
// proceeds, >1 ids is ambiguous (error). Never guesses among candidates.
export function selectConfluencePageId(output) {
  const ids = extractPageIds(output)
  if (ids.length === 0) return { status: 'empty', pageId: null }
  if (ids.length > 1) return { status: 'error', pageId: null, reason: 'ambiguous', ids }
  return { status: 'ok', pageId: ids[0] }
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
export function makeAttempt({
  attempt_id,
  tool,
  argv,
  started_at,
  finished_at,
  exit_code = null,
  status,
  query_or_url = null,
  result_urls = [],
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
    query_or_url,
    result_urls,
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

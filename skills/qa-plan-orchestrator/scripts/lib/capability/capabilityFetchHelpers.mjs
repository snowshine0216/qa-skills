// Pure helpers for capabilityFetchRunner.mjs (plan Item 5.1/5.2; ADR 0025 §4).
// Split out of the runner so the orchestration file stays readable: everything
// here is a pure function (no I/O, no clock, no subprocess) that the runner
// composes around its three I/O-edge adapters (Confluence, Tavily, HTTP).
import { relative } from 'node:path'

// Compatibility facade (Batch 2 decomposition): Confluence CQL-query
// construction + hit classification/selection now live in
// capabilityConfluenceQuery.mjs. Re-exported here so every existing import
// path keeps working — facade removal is Batch 9.
export {
  classifyPageIdCandidates,
  classifyConfluenceFind,
  CONFLUENCE_SELECT_CEILING,
  clampSelectedHitIds,
  buildCapabilitySearchCql,
} from './capabilityConfluenceQuery.mjs'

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

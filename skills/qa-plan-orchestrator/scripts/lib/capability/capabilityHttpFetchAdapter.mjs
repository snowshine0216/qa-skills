// Bounded, allowlisted HTTP hydration adapter, split out of
// capabilityFetchRunner.mjs (Batch 2 decomposition). Hydrates the URLs the
// Tavily discovery adapter found, through capabilityHttpFetch.mjs's SSRF
// guard (fetchAllowlistedArtifact) — never Tavily's own artifact, which is
// discovery-only (ADR 0025 §4).
import { join } from 'node:path'
import { fetchAllowlistedArtifact } from './capabilityHttpFetch.mjs'
import { dedupeSortUrls, isAllowedCapabilityOrigin, makeAttempt, artifactRelativePath } from './capabilityFetchHelpers.mjs'

const HTTP_MAX_REDIRECTS = 5
const HTTP_MAX_BYTES_PER_ARTIFACT = 5_242_880

// Pure: the successful-fetch receipt shape.
function buildHttpOkAttempt({ attemptId, argv, started, finished, url, fetchRoot, artifactPath, result }) {
  return {
    ok: true,
    bytes: result.bytes,
    attempt: makeAttempt({
      attempt_id: attemptId, tool: 'http-fetch', argv, started_at: started, finished_at: finished,
      exit_code: 0, status: 'ok', query_or_url: url, effective_url: result.effectiveUrl,
      artifact_id: attemptId, artifact: artifactRelativePath(fetchRoot, artifactPath), artifact_sha256: result.sha256,
    }),
  }
}

// Pure: fetchAllowlistedArtifact hands back a STRUCTURED refusal —
// {ok:false, status, error:{code, message}} with `code` drawn from the closed
// enum in capabilityHttpFetch.mjs — and this used to be dropped, recording a
// bare `status:'error'`. The first live canary run paid for that: a
// corporate split-horizon DNS resolved a public docs host to an RFC1918
// address, the SSRF guard correctly refused with
// CAPABILITY_FETCH_PRIVATE_ADDRESS, and the receipt said nothing — turning a
// ~30-second read into a hand-instrumented deep dive. Step 9 cannot
// distinguish "the guard refused a private-resolving host" from "the page
// 404'd" from "wrong content type" without this. No parsing and no guessing:
// `code` is a structured field, copied verbatim; anything absent degrades to
// null rather than to a fabricated code.
function buildHttpErrorAttempt({ attemptId, argv, started, finished, url, result }) {
  return {
    ok: false,
    bytes: 0,
    attempt: makeAttempt({
      attempt_id: attemptId, tool: 'http-fetch', argv, started_at: started, finished_at: finished,
      exit_code: null, status: 'error', reason: result.error?.code ?? null, http_status: result.status ?? null,
      query_or_url: url, effective_url: result.effectiveUrl,
    }),
  }
}

// I/O edge: one allowlisted URL -> {ok, bytes, attempt}. Permissive: no
// origin/private guard. Strict: exact host origin PLUS the configured domain
// suffixes for the per-hop guard, so an allowlisted->allowlisted redirect
// across the strategy.com/microstrategy.com rebrand is followed instead of
// refused (#364) — passing only [hostOrigin] would confine every redirect to
// the single requested origin.
async function fetchOneHttpArtifact({ url, allowOrigins, allowAllOrigins, fetchImpl, lookup, fetchRoot, now, nextAttemptId }) {
  const attemptId = nextAttemptId()
  const artifactPath = join(fetchRoot, `${attemptId}-http.artifact`)
  const argv = ['native-fetch', '--max-redirects', String(HTTP_MAX_REDIRECTS), '--max-bytes', String(HTTP_MAX_BYTES_PER_ARTIFACT), url]
  const started = now()
  const hostOrigin = new URL(url).origin
  const result = await fetchAllowlistedArtifact({
    url,
    artifactTemp: artifactPath,
    allowOrigins: allowAllOrigins ? [] : [hostOrigin],
    allowOriginSuffixes: allowAllOrigins ? [] : allowOrigins,
    allowAllOrigins,
    allowPrivate: allowAllOrigins,
    maxRedirects: HTTP_MAX_REDIRECTS,
    maxBytes: HTTP_MAX_BYTES_PER_ARTIFACT,
    fetchImpl,
    lookup,
  })
  const finished = now()
  const ctx = { attemptId, argv, started, finished, url }

  return result.ok
    ? buildHttpOkAttempt({ ...ctx, fetchRoot, artifactPath, result })
    : buildHttpErrorAttempt({ ...ctx, result })
}

// I/O edge: bounded, allowlisted HTTP hydration of Tavily-discovered URLs.
// Sequential by construction, so "stop issuing new fetches once a cap trips"
// is automatic — the loop simply never starts another iteration once either
// cap check fails; an already-started fetch (there is at most one in flight
// at a time here) always completes.
export async function runHttpAdapters({
  urls, allowOrigins, allowAllOrigins, fetchImpl, lookup, fetchRoot, now, nextAttemptId, maxHttpFetches, maxHttpTotalBytes,
}) {
  // Default-permissive (Step 2): skip the origin pre-filter entirely — the
  // guard still enforces https/creds/port/IP-literal, so a non-https URL is
  // still rejected there, just not by a suffix allowlist. In STRICT mode the
  // suffix pre-filter stays.
  const deduped = dedupeSortUrls(urls)
  const candidates = allowAllOrigins ? deduped : deduped.filter((u) => isAllowedCapabilityOrigin(u, allowOrigins))
  const attempts = []
  let acceptedBytes = 0
  let issued = 0

  for (const url of candidates) {
    if (issued >= maxHttpFetches) break
    if (acceptedBytes >= maxHttpTotalBytes) break
    issued += 1

    const result = await fetchOneHttpArtifact({ url, allowOrigins, allowAllOrigins, fetchImpl, lookup, fetchRoot, now, nextAttemptId })
    attempts.push(result.attempt)
    if (result.ok) acceptedBytes += result.bytes
  }

  return attempts
}

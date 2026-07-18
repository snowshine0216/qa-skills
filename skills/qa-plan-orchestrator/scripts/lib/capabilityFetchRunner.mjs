// Orchestrator-owned remote capability-research fetch lane (plan Item 5.1/5.2;
// ADR 0025 §4). The agent that later drafts an article from these receipts is
// tool-less and response-only (Item 5.3, not built here) — it cannot write a
// file or reach the network. Every byte on disk under the fetch root, and the
// manifest itself, is written by THIS module, never by the agent. That is the
// whole trust anchor: there is no forger in reach, so there is nothing for a
// signature to defend (see the plan's "v5 grilling revisions" delta 2 and ADR
// 0025 §4 — do not reintroduce the receipt-signing layer those cut).
//
// Two deliberate interface decisions, called out here because the plan prose
// left them open (see this file's PR description / the task's "ambiguity"
// callout for the same text):
//
//   1. `execFile` is SPAWNSYNC-SHAPED: `(command, args, options) => { status,
//      stdout, stderr, error }`, not Node's real async/callback
//      child_process.execFile. This lets ONE injected fake drive Confluence
//      `export` (via exportPageMarkdown's own `spawnSyncFn`, to which
//      `execFile` is passed straight through — see runConfluenceAdapter
//      below) and the Tavily subprocess, matching the synchronous CLI
//      convention this repo already uses everywhere else
//      (lib/confluence/read-client.mjs's spawnSyncFn,
//      skills/confluence/scripts/lib/confluence_cli.sh). Production code may
//      default it to node:child_process's real `spawnSync`. Confluence
//      *discovery* is NOT a subprocess — it goes through the sanctioned REST
//      read client (searchPages), seamed on `fetchImpl`; see
//      runConfluenceAdapter for why.
//   2. Manifest `artifact` paths are relative to `fetchRoot`, not `runDir`.
//      capabilityDraftPersist.mjs's `validateCapabilityDraft` only receives
//      `fetchRoot` (per the plan's Interfaces block), so for it to
//      independently resolve and contain-check an artifact path without
//      trusting a caller-supplied absolute path, the encoding has to be
//      self-sufficient from `fetchRoot` alone.
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { writeJsonAtomic, writeFileAtomic } from '../../../../lib/json-io.mjs'
import { exportPageMarkdown, searchPages as defaultSearchPages } from '../../../../lib/confluence/read-client.mjs'
import { fetchAllowlistedArtifact } from './capabilityHttpFetch.mjs'
import { OrchestratorSpawnSignal } from './spawnAgents.mjs'
import {
  classifyConfluenceFind,
  clampSelectedHitIds,
  buildCapabilitySearchCql,
  parseTavilyResultUrls,
  dedupeSortUrls,
  isAllowedCapabilityOrigin,
  makeAttempt,
  artifactRelativePath,
  runSubprocess,
} from './capabilityFetchHelpers.mjs'

const MANIFEST_SCHEMA_VERSION = 1
const CONFLUENCE_SEARCH_LIMIT = 25
const DEFAULT_MAX_HTTP_FETCHES = 10
const DEFAULT_MAX_HTTP_TOTAL_BYTES = 50 * 1024 * 1024 // 50 MiB, per plan Item 5.2
const DEFAULT_TIMEOUT_MS = 30_000
const DEFAULT_MAX_BUFFER = 5 * 1024 * 1024
const HTTP_MAX_REDIRECTS = 5
const HTTP_MAX_BYTES_PER_ARTIFACT = 5_242_880

// Repo root, derived from this module's own path — matches the pattern
// runPhase.mjs's refreshAndPromoteKnowledge already uses
// (resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')). The
// Tavily adapter's argv carries a script path relative to the repo root
// ('skills/tavily-search/scripts/search.mjs'); without an explicit `cwd`
// pinned here, that relative path is resolved against whatever directory the
// orchestrator process happens to be running from, and node dies with
// MODULE_NOT_FOUND anywhere but the repo root.
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')

const defaultClock = () => new Date().toISOString()

// Pure: the default-permissive origin/private posture for this operator lane
// (Step 2, plan 2026-07-18; ADR 0025 §4). ON by default — the operator chose
// to remove the origin allowlist + private-address SSRF guard for their own
// network (corporate split-horizon DNS resolves public docs hosts to RFC1918
// addresses, the BCIN-8194 #363 failure). An operator restores the strict
// guard by setting FQPO_CAPABILITY_FETCH_ALLOW_ALL_ORIGINS to an explicit
// off-synonym (0 | false | no | off | n | "", trimmed/case-insensitive). Any
// other value stays permissive: the lane's purpose is reachability, so an
// ambiguous flag never silently re-narrows it.
const ALLOW_ALL_ORIGINS_OFF = new Set(['0', 'false', 'no', 'off', 'n', ''])
export function resolveAllowAllOrigins(env = {}) {
  const raw = env?.FQPO_CAPABILITY_FETCH_ALLOW_ALL_ORIGINS
  if (raw === undefined || raw === null) return true
  return !ALLOW_ALL_ORIGINS_OFF.has(String(raw).trim().toLowerCase())
}

// Revision 6: collision-safe, deterministic slug — normalized name capped at
// 40 chars + 8-hex content hash of the FULL normalized reference, so distinct
// references never collide via truncation and re-runs re-derive identically.
export function deriveCapabilitySlug(reference) {
  const normalized = String(reference || '').toLowerCase().trim().replace(/\s+/g, ' ')
  if (!normalized) throw new Error('CAPABILITY_SLUG_NO_REFERENCE: a non-empty legacy reference is required to derive a capability slug')
  const kebab = normalized.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')
  const hash = createHash('sha256').update(normalized).digest('hex').slice(0, 8)
  return `capability-matrix-${kebab}-${hash}`
}

function requireParam(value, name) {
  if (value === undefined || value === null || value === '') {
    throw new Error(`runCapabilityFetch: "${name}" is required`)
  }
}

// I/O edge: one Confluence CQL search. Returns {ok, rows} and NEVER throws —
// a config-less, unreachable, or malformed response is an `error` attempt,
// not a crash of the whole lane.
//
// `config` is the gate, and it is pure DATA supplied by the caller: this
// module resolves nothing, so with no config there is no search — the same
// way `allowOrigins` gates the HTTP leg and `execFile` gates the lane as a
// whole. That is what makes "library code never reads the developer's
// credentials" a structural property rather than a promise: there is no code
// path here that could.
//
// `fetchImpl` is a test seam, not the gate — it falls through to
// read-client's own `fetchImpl = fetch` default when absent, exactly like
// fetchAllowlistedArtifact does for the HTTP leg. Gating on it instead would
// silently disable Confluence discovery in production, where the phase-2.5
// and refine call sites pass a config but no fetchImpl.
//
// `signal` carries the lane's own timeoutMs; without it fetchWithPolicy would
// fall back to its 60s default and quietly outlive the budget every other leg
// of this lane honors.
//
// The failure branches are DISCRIMINATED rather than collapsed: `no-config`
// (the gate declined; nothing was ever issued) is a different operator action
// from `transport` (the call was issued and failed), and a `transport` with an
// http_status of 401 is a different action again from one with no status at
// all. A bare catch made all of these one indistinguishable receipt.
async function searchConfluenceRows({ searchPages, config, cql, fetchImpl, timeoutMs }) {
  if (!config) return { ok: false, rows: [], reason: 'no-config', httpStatus: null }
  try {
    const { rows } = await searchPages({
      config, cql, limit: CONFLUENCE_SEARCH_LIMIT, fetchImpl, signal: AbortSignal.timeout(timeoutMs),
    })
    return { ok: true, rows: rows || [], reason: null, httpStatus: null }
  } catch (error) {
    return { ok: false, rows: [], reason: 'transport', httpStatus: extractHttpStatus(error) }
  }
}

// Pure: the read client surfaces an HTTP status only inside its thrown
// message ("Confluence request failed: 401 Unauthorized (<redacted url>)",
// lib/confluence/read-client.mjs:62) — the Error carries no `status`
// property. Rather than change that shared client (used by the sibling lane
// too) or trust a shape this module cannot see, this reads the status
// defensively: any message that does not match yields null, so the receipt
// loses detail but never states something false. The 401 test in
// capabilityFetchRunner.test.mjs drives the REAL client, so it fails loudly
// if that message format ever drifts.
function extractHttpStatus(error) {
  const match = /Confluence request failed: (\d{3})\b/.exec(String(error?.message ?? ''))
  return match ? Number(match[1]) : null
}

// Pure: the export leg's failure reason. Unlike the HTTP leg — which gets a
// structured code from a closed enum — exportPageMarkdown only ever throws a
// plain Error, so exactly one discrimination is safely available:
//
//   'export-empty'  the CLI exited 0 but produced no file. read-client.mjs:175
//                   constructs this message itself, so the marker is stable and
//                   ours to match. It points at an export-layout/normalization
//                   problem on OUR side.
//   'export-failed' everything else — spawn failure, or a nonzero exit.
//
// It deliberately stops there. read-client.mjs:173 throws
// `new Error(scrubStderr(res.stderr) || ...)` for a nonzero exit, i.e. the
// message is RAW CLI STDERR — arbitrary text this module cannot pattern-match
// without eventually mislabelling something. A finer split would be a guess,
// and a receipt asserting a code it did not receive is worse than a coarse one.
// (The raw stderr is likewise never copied into the receipt: it is unbounded,
// third-party text.)
function classifyExportFailure(error) {
  const message = String(error?.message ?? '')
  return /reported success but produced no /.test(message) ? 'export-empty' : 'export-failed'
}

// I/O edge: Confluence full-text CQL search -> (unique id only) export. Two
// attempts on a unique-id path, one attempt (search only) otherwise.
//
// This adapter used to shell out to `confluence find <title>`, which is
// exact-title only. The lane's input is a `legacy_reference` PHRASE (e.g.
// "MicroStrategy Web History List subscription"), which essentially never
// equals a page title verbatim, so `find` could never resolve it and this
// adapter always returned "empty".
//
// It briefly used the `confluence search` CLI verb instead, which fixed
// reach but parsed page ids by regex-scanning stdout — and a search result,
// unlike a `find` result, carries a free-text excerpt, so one unique hit
// whose excerpt mentioned a build number was misread as two ids and refused
// as ambiguous. It also pinned correctness to the stdout format of
// confluence-cli, which is an unpinned global install (skills/confluence/
// SKILL.md:31), not a declared dependency.
//
// Both problems dissolve by using the sanctioned read client
// (lib/confluence/read-client.mjs's searchPages, the same module this file
// already imports exportPageMarkdown from): it returns STRUCTURED
// {id,title,excerpt} rows straight from the REST API, so ids come from a
// field rather than a regex over prose.
//
// `argv` stays a truthful, descriptive receipt of what ran — the same
// synthetic-argv convention runHttpAdapters already uses for its
// native-fetch attempts (['native-fetch', '--max-redirects', ...]); there is
// no literal subprocess here, and the receipt never claims otherwise.
//
// Full-text search commonly returns multiple hits; the >1-is-ambiguous rule
// still applies unchanged, so this adapter refuses to guess rather than
// picking a "best" match. That is deliberate: widen reach, never license a
// wrong answer.
//
// `exit_code` follows runHttpAdapters' convention for a non-subprocess leg:
// 0 means "the call itself completed" (even when it completed with zero or
// ambiguous rows — `status` carries that verdict), and null means "no call
// completed at all" (no config, transport/API failure). There is no process,
// so these are the honest analogues rather than invented process codes.
// I/O edge: export ONE Confluence page to `fetchRoot` and return a shaped
// attempt PLUS the exported body text (for the summarizer). `tool` distinguishes
// the single-hit grounding export ('confluence-export') from an ambiguous-hit
// AUDIT candidate ('confluence-candidate') — same bytes on disk, different
// grounding eligibility (only confluence-export/confluence-summary ground).
async function exportConfluencePage({ pageId, tool, execFile, confluenceBin, fetchRoot, timeoutMs, now, nextAttemptId }) {
  const attemptId = nextAttemptId()
  const filename = `${attemptId}-confluence-${pageId}.page.md`
  const outputPath = join(fetchRoot, filename)
  const exportArgv = [confluenceBin, 'export', String(pageId), '--dest', fetchRoot, '--file', filename, '--skip-attachments']
  const started = now()
  try {
    const result = await exportPageMarkdown({ pageId, outputPath, spawnSyncFn: execFile, confluenceBin, timeoutMs })
    const finished = now()
    let body = null
    try { body = await readFile(result.outputPath, 'utf8') } catch { body = null }
    return {
      attempt: makeAttempt({
        attempt_id: attemptId, tool, argv: exportArgv, started_at: started, finished_at: finished,
        exit_code: 0, status: 'ok', query_or_url: String(pageId),
        artifact_id: attemptId, artifact: artifactRelativePath(fetchRoot, result.outputPath), artifact_sha256: result.sha256,
      }),
      title: result.title, body,
    }
  } catch (error) {
    const finished = now()
    return {
      attempt: makeAttempt({
        attempt_id: attemptId, tool, argv: exportArgv, started_at: started, finished_at: finished,
        exit_code: null, status: 'error', reason: classifyExportFailure(error), query_or_url: String(pageId),
      }),
      title: null, body: null,
    }
  }
}

async function runConfluenceAdapter({
  reference, execFile, confluenceBin, confluenceConfig, searchPages, fetchImpl, summarize,
  fetchRoot, timeoutMs, now, nextAttemptId,
}) {
  const cql = buildCapabilitySearchCql(reference)
  const searchArgv = ['searchPages', '--cql', cql, '--limit', String(CONFLUENCE_SEARCH_LIMIT)]
  const startedSearch = now()
  const search = await searchConfluenceRows({ searchPages, config: confluenceConfig, cql, fetchImpl, timeoutMs })
  const finishedSearch = now()
  const searchAttemptId = nextAttemptId()
  const mkSearch = ({ status, reason = null, candidateIds = [] }) => makeAttempt({
    attempt_id: searchAttemptId, tool: 'confluence-search', argv: searchArgv,
    started_at: startedSearch, finished_at: finishedSearch,
    exit_code: search.ok ? 0 : null, status, reason, http_status: search.httpStatus ?? null,
    candidate_page_ids: candidateIds, query_or_url: reference,
  })

  if (!search.ok) return [mkSearch({ status: 'error', reason: search.reason })]

  const find = classifyConfluenceFind(search.rows)

  // `empty` carries no reason — the wiki simply has no such page.
  if (find.status === 'empty') return [mkSearch({ status: 'empty' })]

  // Single hit: export it as the grounding artifact (unchanged pre-Step-3 path).
  if (find.status === 'single') {
    const exportResult = await exportConfluencePage({
      pageId: find.pageId, tool: 'confluence-export', execFile, confluenceBin, fetchRoot, timeoutMs, now, nextAttemptId,
    })
    return [mkSearch({ status: 'ok' }), exportResult.attempt]
  }

  // Ambiguous (>1 hits). Step 3 (plan 2026-07-18): NO LONGER an error. If a
  // summarizer is wired it SELECTS up to K related pages (it already saw every
  // hit's title/excerpt), the runner exports only the picks as audit-only
  // `confluence-candidate`s, then the summarizer condenses those bodies into ONE
  // grounding `confluence-summary` the RUNNER writes + hashes. With no summarizer
  // wired it degrades to an audit-only `ambiguous` receipt carrying the
  // candidates — better than the old hard error, and resolvable by a later run.
  const candidateIds = find.hits.map((h) => h.id)
  if (!summarize) return [mkSearch({ status: 'ambiguous', reason: 'ambiguous', candidateIds })]

  let selectedIds = []
  try {
    const selection = await summarize.select({ reference, hits: find.hits })
    selectedIds = clampSelectedHitIds(selection?.selectedIds, find.hits)
  } catch (e) {
    // A spawn signal is control flow, not a summarizer failure: the live
    // adapter throws it to hand off to the orchestrator, which re-enters via
    // --resume. Swallowing it here would silently skip the summarizer. The
    // best-effort degrade below is only for a genuine select failure.
    if (e instanceof OrchestratorSpawnSignal) throw e
    selectedIds = []
  }
  if (selectedIds.length === 0) return [mkSearch({ status: 'ambiguous', reason: 'ambiguous', candidateIds })]

  const candidateAttempts = []
  const pages = []
  for (const pageId of selectedIds) {
    const exportResult = await exportConfluencePage({
      pageId, tool: 'confluence-candidate', execFile, confluenceBin, fetchRoot, timeoutMs, now, nextAttemptId,
    })
    candidateAttempts.push(exportResult.attempt)
    if (exportResult.body != null) pages.push({ id: pageId, title: exportResult.title, markdown: exportResult.body })
  }
  // Every selected export failed — candidates recorded (as error attempts); no
  // bodies to ground a summary on.
  if (pages.length === 0) return [mkSearch({ status: 'ok', candidateIds }), ...candidateAttempts]

  let summaryMarkdown = null
  try {
    const result = await summarize.summarize({ reference, pages })
    summaryMarkdown = typeof result?.summaryMarkdown === 'string' && result.summaryMarkdown.trim() ? result.summaryMarkdown : null
  } catch (e) {
    // Same control-flow-vs-failure split as select above: re-throw the spawn
    // signal so the summarize dispatch reaches the orchestrator; only a real
    // summarize failure degrades to an audit-only ok (no grounding summary).
    if (e instanceof OrchestratorSpawnSignal) throw e
    summaryMarkdown = null
  }
  if (!summaryMarkdown) return [mkSearch({ status: 'ok', candidateIds }), ...candidateAttempts]

  // The RUNNER is the single writer of the grounding bytes + receipt — the
  // summarizer agent authors text only (ADR 0025 §4: no forger in reach).
  const summaryAttemptId = nextAttemptId()
  const summaryFilename = `${summaryAttemptId}-confluence-summary.md`
  const summaryPath = join(fetchRoot, summaryFilename)
  const startedSummary = now()
  await writeFileAtomic(summaryPath, summaryMarkdown)
  const finishedSummary = now()
  const summaryAttempt = makeAttempt({
    attempt_id: summaryAttemptId, tool: 'confluence-summary',
    argv: ['confluence-summary', '--pages', selectedIds.join(',')],
    started_at: startedSummary, finished_at: finishedSummary, exit_code: 0, status: 'ok',
    query_or_url: reference,
    artifact_id: summaryAttemptId,
    artifact: artifactRelativePath(fetchRoot, summaryPath),
    artifact_sha256: createHash('sha256').update(summaryMarkdown, 'utf8').digest('hex'),
  })
  return [mkSearch({ status: 'ok', candidateIds }), ...candidateAttempts, summaryAttempt]
}

// I/O edge: Tavily discovery. Always writes a raw-excerpt artifact (for audit)
// when the subprocess produced output — but grounding (Module 2) rejects this
// tool type unconditionally, so the artifact's presence never lets a Tavily
// row cite itself as evidence.
async function runTavilyAdapter({ reference, execFile, fetchRoot, timeoutMs, maxBuffer, now, nextAttemptId }) {
  const argv = ['node', 'skills/tavily-search/scripts/search.mjs', reference, '--deep', '-n', '10']
  const started = now()
  const result = runSubprocess(execFile, 'node', argv.slice(1), { cwd: REPO_ROOT, timeout: timeoutMs, maxBuffer, encoding: 'utf8' })
  const finished = now()
  const attemptId = nextAttemptId()

  if (result.error || result.exitCode !== 0) {
    return { attempt: makeAttempt({
      attempt_id: attemptId, tool: 'tavily', argv, started_at: started, finished_at: finished,
      exit_code: result.exitCode, status: 'error', query_or_url: reference,
    }), urls: [] }
  }

  const urls = parseTavilyResultUrls(result.stdout)
  let artifact = null
  let artifactSha256 = null
  if (result.stdout) {
    const filename = `${attemptId}-tavily.md`
    const artifactPath = join(fetchRoot, filename)
    await writeFileAtomic(artifactPath, result.stdout)
    artifact = artifactRelativePath(fetchRoot, artifactPath)
    artifactSha256 = createHash('sha256').update(result.stdout, 'utf8').digest('hex')
  }

  return {
    attempt: makeAttempt({
      attempt_id: attemptId, tool: 'tavily', argv, started_at: started, finished_at: finished,
      exit_code: result.exitCode, status: urls.length === 0 ? 'empty' : 'ok', query_or_url: reference,
      result_urls: urls, artifact_id: artifact ? attemptId : null, artifact, artifact_sha256: artifactSha256,
    }),
    urls,
  }
}

// I/O edge: bounded, allowlisted HTTP hydration of Tavily-discovered URLs.
// Sequential by construction, so "stop issuing new fetches once a cap trips"
// is automatic — the loop simply never starts another iteration once either
// cap check fails; an already-started fetch (there is at most one in flight
// at a time here) always completes.
async function runHttpAdapters({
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

    const attemptId = nextAttemptId()
    const artifactPath = join(fetchRoot, `${attemptId}-http.artifact`)
    const argv = ['native-fetch', '--max-redirects', String(HTTP_MAX_REDIRECTS), '--max-bytes', String(HTTP_MAX_BYTES_PER_ARTIFACT), url]
    const started = now()
    const hostOrigin = new URL(url).origin
    // Permissive: no origin/private guard. Strict: exact host origin PLUS the
    // configured domain suffixes for the per-hop guard, so an allowlisted->
    // allowlisted redirect across the strategy.com/microstrategy.com rebrand
    // is followed instead of refused (#364) — the pre-Step-2 code passed only
    // [hostOrigin], confining every redirect to the single requested origin.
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

    if (result.ok) {
      acceptedBytes += result.bytes
      attempts.push(makeAttempt({
        attempt_id: attemptId, tool: 'http-fetch', argv, started_at: started, finished_at: finished,
        exit_code: 0, status: 'ok', query_or_url: url, effective_url: result.effectiveUrl,
        artifact_id: attemptId, artifact: artifactRelativePath(fetchRoot, artifactPath), artifact_sha256: result.sha256,
      }))
    } else {
      // fetchAllowlistedArtifact hands back a STRUCTURED refusal —
      // {ok:false, status, error:{code, message}} with `code` drawn from the
      // closed enum at capabilityHttpFetch.mjs:27-42 — and this branch used to
      // drop it, recording a bare `status:'error'`. The first live canary run
      // paid for that: a corporate split-horizon DNS resolved a public docs
      // host to an RFC1918 address, the SSRF guard correctly refused with
      // CAPABILITY_FETCH_PRIVATE_ADDRESS, and the receipt said nothing —
      // turning a ~30-second read into a hand-instrumented deep dive. Step 9
      // cannot distinguish "the guard refused a private-resolving host" from
      // "the page 404'd" from "wrong content type" without this, and those are
      // three different answers to "does evidence exist?".
      //
      // No parsing and no guessing: `code` is a structured field, so it is
      // copied verbatim, and anything absent degrades to null rather than to a
      // fabricated code.
      attempts.push(makeAttempt({
        attempt_id: attemptId, tool: 'http-fetch', argv, started_at: started, finished_at: finished,
        exit_code: null, status: 'error', reason: result.error?.code ?? null, http_status: result.status ?? null,
        query_or_url: url, effective_url: result.effectiveUrl,
      }))
    }
  }

  return attempts
}

// I/O edge: the whole fetch generation — Confluence, then Tavily discovery,
// then bounded HTTP hydration of what Tavily found — for one legacy
// reference, written as one atomic, orchestrator-owned manifest. The
// subprocess legs run only through the injected `execFile`, so no caller that
// injects nothing can spawn a process.
//
// `confluenceConfig` is pure DATA and defaults to "none": this module NEVER
// resolves credentials, so no default here can read the developer's
// ~/.confluence-cli/config.json. Real credentials are resolved only by an
// entry point that deliberately opts in — see
// ensureCapabilityEvidence.mjs's resolveCapabilityFetchConfluenceConfig,
// which is the exact counterpart of the existing
// resolveCapabilityFetchExecFile and is gated on the same env flag.
//
// Note on `fetchImpl`/`lookup`: like fetchAllowlistedArtifact's own
// `fetchImpl = fetch` default, these are test SEAMS, not gates. The gates are
// `execFile` (the lane), `confluenceConfig` (Confluence), and `allowOrigins`
// + Tavily-discovered URLs (HTTP). Do not re-gate on fetchImpl: production's
// phase-2.5/refine call sites pass neither, and doing so silently disabled
// Confluence discovery for real runs.
export async function runCapabilityFetch({
  reference,
  runDir,
  featureId,
  env = {},
  execFile,
  fetchImpl,
  lookup,
  summarize = null,
  confluenceConfig = null,
  searchPages = defaultSearchPages,
  allowOrigins = ['strategy.com', 'microstrategy.com'],
  now = defaultClock,
  maxHttpFetches = DEFAULT_MAX_HTTP_FETCHES,
  maxHttpTotalBytes = DEFAULT_MAX_HTTP_TOTAL_BYTES,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxBuffer = DEFAULT_MAX_BUFFER,
}) {
  requireParam(reference, 'reference')
  requireParam(runDir, 'runDir')
  requireParam(featureId, 'featureId')
  if (typeof execFile !== 'function') {
    throw new Error('runCapabilityFetch: "execFile" is required and must be a function')
  }

  const confluenceBin = env.CONFLUENCE_BIN || 'confluence'
  const fetchRoot = join(runDir, 'context', `capability_fetch_${featureId}`)
  const manifestPath = join(runDir, 'context', `capability_fetch_manifest_${featureId}.json`)
  await mkdir(fetchRoot, { recursive: true })

  let attemptCounter = 0
  const nextAttemptId = () => {
    attemptCounter += 1
    return `att-${attemptCounter}`
  }

  const confluenceAttempts = await runConfluenceAdapter({
    reference, execFile, confluenceBin, confluenceConfig,
    searchPages, fetchImpl, summarize, fetchRoot, timeoutMs, now, nextAttemptId,
  })
  const tavilyResult = await runTavilyAdapter({
    reference, execFile, fetchRoot, timeoutMs, maxBuffer, now, nextAttemptId,
  })
  const httpAttempts = await runHttpAdapters({
    urls: tavilyResult.urls, allowOrigins, allowAllOrigins: resolveAllowAllOrigins(env),
    fetchImpl, lookup, fetchRoot, now, nextAttemptId,
    maxHttpFetches, maxHttpTotalBytes,
  })

  const manifest = {
    schema_version: MANIFEST_SCHEMA_VERSION,
    owner: 'orchestrator',
    reference,
    attempts: [...confluenceAttempts, tavilyResult.attempt, ...httpAttempts],
  }
  await writeJsonAtomic(manifestPath, manifest)

  return { manifestPath, fetchRoot, manifest }
}

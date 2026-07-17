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
//      `find`, Confluence `export` (via exportPageMarkdown's own
//      `spawnSyncFn`, to which `execFile` is passed straight through — see
//      runConfluenceAdapter below), and the Tavily subprocess, matching the
//      synchronous CLI convention this repo already uses everywhere else
//      (lib/confluence/read-client.mjs's spawnSyncFn,
//      skills/confluence/scripts/lib/confluence_cli.sh). Production code may
//      default it to node:child_process's real `spawnSync`.
//   2. Manifest `artifact` paths are relative to `fetchRoot`, not `runDir`.
//      capabilityDraftPersist.mjs's `validateCapabilityDraft` only receives
//      `fetchRoot` (per the plan's Interfaces block), so for it to
//      independently resolve and contain-check an artifact path without
//      trusting a caller-supplied absolute path, the encoding has to be
//      self-sufficient from `fetchRoot` alone.
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { writeJsonAtomic, writeFileAtomic } from '../../../../lib/json-io.mjs'
import { exportPageMarkdown } from '../../../../lib/confluence/read-client.mjs'
import { fetchAllowlistedArtifact } from './capabilityHttpFetch.mjs'
import {
  selectConfluencePageId,
  parseTavilyResultUrls,
  dedupeSortUrls,
  isAllowedCapabilityOrigin,
  makeAttempt,
  artifactRelativePath,
  runSubprocess,
} from './capabilityFetchHelpers.mjs'

const MANIFEST_SCHEMA_VERSION = 1
const DEFAULT_MAX_HTTP_FETCHES = 10
const DEFAULT_MAX_HTTP_TOTAL_BYTES = 50 * 1024 * 1024 // 50 MiB, per plan Item 5.2
const DEFAULT_TIMEOUT_MS = 30_000
const DEFAULT_MAX_BUFFER = 5 * 1024 * 1024
const HTTP_MAX_REDIRECTS = 5
const HTTP_MAX_BYTES_PER_ARTIFACT = 5_242_880

const defaultClock = () => new Date().toISOString()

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

// I/O edge: Confluence find -> (unique id only) export. Two attempts on a
// unique-id path, one attempt (find only) otherwise. Never guesses among
// ambiguous ids — matches find_pages_by_title's proven contract exactly.
async function runConfluenceAdapter({ reference, execFile, confluenceBin, fetchRoot, timeoutMs, maxBuffer, now, nextAttemptId }) {
  const findArgv = [confluenceBin, 'find', reference]
  const startedFind = now()
  const find = runSubprocess(execFile, confluenceBin, ['find', reference], { timeout: timeoutMs, maxBuffer, encoding: 'utf8' })
  const finishedFind = now()
  const findAttemptId = nextAttemptId()

  if (find.error || find.exitCode !== 0) {
    return [makeAttempt({
      attempt_id: findAttemptId, tool: 'confluence-find', argv: findArgv,
      started_at: startedFind, finished_at: finishedFind, exit_code: find.exitCode, status: 'error',
      query_or_url: reference,
    })]
  }

  const selection = selectConfluencePageId(find.stdout)
  if (selection.status !== 'ok') {
    return [makeAttempt({
      attempt_id: findAttemptId, tool: 'confluence-find', argv: findArgv,
      started_at: startedFind, finished_at: finishedFind, exit_code: find.exitCode, status: selection.status,
      query_or_url: reference,
    })]
  }

  const findAttempt = makeAttempt({
    attempt_id: findAttemptId, tool: 'confluence-find', argv: findArgv,
    started_at: startedFind, finished_at: finishedFind, exit_code: find.exitCode, status: 'ok',
    query_or_url: reference,
  })

  const { pageId } = selection
  const exportAttemptId = nextAttemptId()
  const filename = `${exportAttemptId}-confluence-${pageId}.page.md`
  const outputPath = join(fetchRoot, filename)
  const exportArgv = [confluenceBin, 'export', String(pageId), '--dest', fetchRoot, '--file', filename, '--skip-attachments']
  const startedExport = now()
  try {
    const result = await exportPageMarkdown({
      pageId, outputPath, spawnSyncFn: execFile, confluenceBin, timeoutMs,
    })
    const finishedExport = now()
    return [findAttempt, makeAttempt({
      attempt_id: exportAttemptId, tool: 'confluence-export', argv: exportArgv,
      started_at: startedExport, finished_at: finishedExport, exit_code: 0, status: 'ok',
      query_or_url: String(pageId),
      artifact_id: exportAttemptId,
      artifact: artifactRelativePath(fetchRoot, result.outputPath),
      artifact_sha256: result.sha256,
    })]
  } catch {
    const finishedExport = now()
    return [findAttempt, makeAttempt({
      attempt_id: exportAttemptId, tool: 'confluence-export', argv: exportArgv,
      started_at: startedExport, finished_at: finishedExport, exit_code: null, status: 'error',
      query_or_url: String(pageId),
    })]
  }
}

// I/O edge: Tavily discovery. Always writes a raw-excerpt artifact (for audit)
// when the subprocess produced output — but grounding (Module 2) rejects this
// tool type unconditionally, so the artifact's presence never lets a Tavily
// row cite itself as evidence.
async function runTavilyAdapter({ reference, execFile, fetchRoot, timeoutMs, maxBuffer, now, nextAttemptId }) {
  const argv = ['node', 'skills/tavily-search/scripts/search.mjs', reference, '--deep', '-n', '10']
  const started = now()
  const result = runSubprocess(execFile, 'node', argv.slice(1), { timeout: timeoutMs, maxBuffer, encoding: 'utf8' })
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
  urls, allowOrigins, fetchImpl, lookup, fetchRoot, now, nextAttemptId, maxHttpFetches, maxHttpTotalBytes,
}) {
  const candidates = dedupeSortUrls(urls).filter((u) => isAllowedCapabilityOrigin(u, allowOrigins))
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
    const result = await fetchAllowlistedArtifact({
      url,
      artifactTemp: artifactPath,
      allowOrigins: [hostOrigin],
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
      attempts.push(makeAttempt({
        attempt_id: attemptId, tool: 'http-fetch', argv, started_at: started, finished_at: finished,
        exit_code: null, status: 'error', query_or_url: url, effective_url: result.effectiveUrl,
      }))
    }
  }

  return attempts
}

// I/O edge: the whole fetch generation — Confluence, then Tavily discovery,
// then bounded HTTP hydration of what Tavily found — for one legacy
// reference, written as one atomic, orchestrator-owned manifest. Never
// touches the filesystem or a real subprocess/network directly for
// confluence/tavily; always through the injected `execFile` (and, for HTTP,
// `fetchImpl`/`lookup`), so this function is fully offline/deterministic in
// tests.
export async function runCapabilityFetch({
  reference,
  runDir,
  featureId,
  env = {},
  execFile,
  fetchImpl,
  lookup,
  allowOrigins = ['strategy.com'],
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
    reference, execFile, confluenceBin, fetchRoot, timeoutMs, maxBuffer, now, nextAttemptId,
  })
  const tavilyResult = await runTavilyAdapter({
    reference, execFile, fetchRoot, timeoutMs, maxBuffer, now, nextAttemptId,
  })
  const httpAttempts = await runHttpAdapters({
    urls: tavilyResult.urls, allowOrigins, fetchImpl, lookup, fetchRoot, now, nextAttemptId,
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

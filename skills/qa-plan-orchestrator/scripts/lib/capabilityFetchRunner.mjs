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
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { writeJsonAtomic } from '../../../../lib/json-io.mjs'
import { searchPages as defaultSearchPages } from '../../../../lib/confluence/read-client.mjs'
import { runConfluenceAdapter } from './capabilityConfluenceFetchAdapter.mjs'
import { runTavilyAdapter } from './capabilityTavilyFetchAdapter.mjs'
import { runHttpAdapters } from './capabilityHttpFetchAdapter.mjs'

const MANIFEST_SCHEMA_VERSION = 1
const DEFAULT_MAX_HTTP_FETCHES = 10
const DEFAULT_MAX_HTTP_TOTAL_BYTES = 50 * 1024 * 1024 // 50 MiB, per plan Item 5.2
const DEFAULT_TIMEOUT_MS = 30_000
const DEFAULT_MAX_BUFFER = 5 * 1024 * 1024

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

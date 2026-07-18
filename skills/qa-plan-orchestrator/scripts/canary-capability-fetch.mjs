#!/usr/bin/env node
// Item 5.6 (plan 2026-07-16-parity-capability-gaps-remediation.md, "5.6 Live
// production-path canary"; ADR 0025 §4). This is deliberately a LIVE-network
// tool: `npm run canary:capability-fetch` exercises the real Tavily
// discovery -> bounded allowlisted HTTP hydration path (and the real
// Confluence discovery leg via the sanctioned `searchPages` REST read client,
// `lib/confluence/read-config.mjs` / `read-client.mjs`, when a complete
// credential tuple resolves from env/.env/~/.confluence-cli/config.json —
// STALE NOTE CORRECTED 2026-07-17 final whole-branch review: this used to say
// "the real Confluence find->export adapter when a `confluence` CLI is
// configured", which described Task 2's pre-round-1 design. Discovery moved
// off the `confluence` CLI subprocess entirely in Task 2 (full-text CQL
// search via `searchPages`, never a `confluence find`/`export` subprocess
// call) — the receipt's `tool: confluence-export` label is a legacy name for
// this leg's OUTPUT, not evidence a CLI is invoked)
// end to end, against the production `runCapabilityFetch` (capabilityFetchRunner.mjs)
// — never a hand-rolled parallel implementation. It is NOT part of `npm test`,
// any `eval:*` gate, or the Jenkinsfile offline-benchmark stage (see the
// plan's Item 5 Verification paragraph and Item 6's out-of-scope note on
// live-network execution never belonging in a commit gate); this script's
// OWN test suite (scripts/test/canaryCapabilityFetch.test.mjs) is fully
// offline, driving this same exported logic with injected fakes.
//
// Fixed KB query: reuses the flagship capability article's own fixture
// reference, `Developer Report Editor sorting` — the exact `legacy_reference`
// string the plan's Item 2 test table pins for a parity-port decision that
// resolves `knowledge/domain/capability-matrix-advanced-sort.md`
// (`source: legacy-capability-research/advanced-sort`). Reusing an
// already-vetted, stable string here (rather than inventing a fresh query)
// means a canary failure is never confounded by an untested search term.
//
// The hash/hop verification below mirrors the production receipt validator's
// own re-hash-from-disk check (capabilityDraftPersist.mjs) at the single
// piece this script needs: every `ok` attempt's declared `artifact_sha256`
// must match the real bytes on disk. It does not duplicate that validator's
// full draft-parsing/evidence-binding machinery, which has no role here —
// this canary proves the FETCH lane, not article authorship.
import { mkdtempSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { lookup as dnsLookup } from 'node:dns/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { runCapabilityFetch } from './lib/capabilityFetchRunner.mjs'
import { resolveConfluenceReadConfig } from '../../../lib/confluence/read-config.mjs'
import { loadDotenv, mergeConfig } from '../../../lib/env.mjs'
import { GROUNDING_TOOLS, isPathInside } from './lib/capabilityDraftPersistHelpers.mjs'

export const CANARY_REFERENCE = 'Developer Report Editor sorting'
const CANARY_FEATURE_ID = 'CANARY'

// Matches capabilityHttpFetch.mjs's own `defaultLookup` exactly — dns.promises
// lookup with {all:true}, so every A/AAAA record the SSRF guard checks is the
// same set a real request would resolve to.
const defaultLookup = (hostname) => dnsLookup(hostname, { all: true })

// I/O edge (local file reads only, no network): the production-receipt-
// validator hash check, applied to every `ok` attempt in a fetch manifest —
// see capabilityDraftPersist.mjs's per-token hash check for the precedent.
// Resolves each attempt's `artifact` path relative to `fetchRoot`, refuses
// anything that would escape `fetchRoot`, re-hashes the actual on-disk bytes,
// and compares against the manifest's own recorded `artifact_sha256`.
export async function verifyManifestArtifactHashes(manifest, fetchRoot) {
  const results = []
  for (const attempt of manifest.attempts || []) {
    if (attempt.status !== 'ok' || !attempt.artifact) continue

    const resolvedPath = resolve(fetchRoot, attempt.artifact)
    if (!isPathInside(fetchRoot, resolvedPath)) {
      results.push({ attemptId: attempt.attempt_id, tool: attempt.tool, ok: false, code: 'CANARY_ARTIFACT_ESCAPES_FETCH_ROOT' })
      continue
    }

    let bytes
    try {
      bytes = await readFile(resolvedPath)
    } catch (error) {
      results.push({ attemptId: attempt.attempt_id, tool: attempt.tool, ok: false, code: 'CANARY_ARTIFACT_MISSING', message: error.message })
      continue
    }

    const sha256 = createHash('sha256').update(bytes).digest('hex')
    if (sha256 !== attempt.artifact_sha256) {
      results.push({ attemptId: attempt.attempt_id, tool: attempt.tool, ok: false, code: 'CANARY_ARTIFACT_HASH_MISMATCH' })
      continue
    }
    results.push({ attemptId: attempt.attempt_id, tool: attempt.tool, ok: true })
  }
  return results
}

// Pure: >=1 hash-verified attempt whose tool is a grounding tool. Tavily
// discovery is excluded on purpose — GROUNDING_TOOLS (shared with
// ensureCapabilityEvidence.mjs's own prompt-eligibility filter) never
// includes 'tavily', so a Tavily-only manifest can never satisfy this even
// though its excerpt artifact hash-verifies cleanly above.
function hasGroundedArtifact(hashResults) {
  return hashResults.some((r) => r.ok && GROUNDING_TOOLS.has(r.tool))
}

// Step 3 (plan 2026-07-18): a Confluence multi-hit now resolves to a
// hash-verified `confluence-summary` grounding artifact, not only a single-hit
// `confluence-export` — both count as "Confluence produced usable evidence".
// (`hasGroundedArtifact` already recognizes both via GROUNDING_TOOLS.)
function hasSuccessfulConfluenceEvidence(hashResults) {
  return hashResults.some((r) => r.ok && (r.tool === 'confluence-export' || r.tool === 'confluence-summary'))
}

// I/O edge: the canary's whole run. Injectable
// execFile/fetchImpl/lookup/env/confluenceConfig so the test suite drives this
// exact function with canned fakes; the bottom-of-file main guard calls it
// with real values only. Returns a plain exit code — never calls process.exit
// itself, so it stays safely callable from a test process (mirrors
// capability-draft-admin.mjs's runCapabilityDraftAdminCli ->
// `process.exitCode = code` idiom).
//
// `confluenceConfig` defaults to "none" — like every other caller, this
// function resolves no credentials itself. The main guard at the bottom of
// this file is the entry point that opts in and resolves the real config,
// because exercising the live path is the canary's whole purpose. A test
// passes a literal config (or `null`), so its outcome never depends on
// whether the machine running it happens to have Confluence credentials.
export async function runCanaryCapabilityFetch({
  env = process.env,
  execFile = spawnSync,
  fetchImpl = fetch,
  lookup = defaultLookup,
  confluenceConfig = null,
} = {}) {
  if (!env.TAVILY_API_KEY) {
    console.log('CANARY_SKIPPED: TAVILY_API_KEY not set')
    return 2
  }

  const runDir = mkdtempSync(join(tmpdir(), 'canary-capability-fetch-'))

  let manifest
  let fetchRoot
  try {
    ({ manifest, fetchRoot } = await runCapabilityFetch({
      reference: CANARY_REFERENCE,
      runDir,
      featureId: CANARY_FEATURE_ID,
      env,
      execFile,
      fetchImpl,
      lookup,
      confluenceConfig,
    }))
  } catch (error) {
    console.error(`CANARY_FETCH_FAILED: ${error.message}`)
    return 1
  }

  const hashResults = await verifyManifestArtifactHashes(manifest, fetchRoot)
  const failedHashes = hashResults.filter((r) => !r.ok)
  if (failedHashes.length > 0) {
    for (const f of failedHashes) {
      console.error(`CANARY_HASH_VERIFICATION_FAILED: attempt ${f.attemptId} (${f.tool}) — ${f.code}${f.message ? `: ${f.message}` : ''}`)
    }
    return 1
  }

  if (!hasGroundedArtifact(hashResults)) {
    console.error('CANARY_NO_GROUNDED_ARTIFACT: no hash-verified confluence-export or http-fetch attempt succeeded')
    return 1
  }

  if (hasSuccessfulConfluenceEvidence(hashResults)) {
    console.log('CANARY_FULL')
    return 0
  }

  console.log('CANARY_PARTIAL: confluence unavailable')
  return 0
}

// I/O edge: running this file directly IS the explicit opt-in, so this is the
// one place in the canary that reads real Confluence credentials. Nothing
// below `runCanaryCapabilityFetch` resolves them — config travels downward as
// data. Degrades to null (a clean `error` attempt, and a CANARY_PARTIAL
// verdict) rather than throwing when no credentials are configured.
//
// DO NOT DRY this into ensureCapabilityEvidence.mjs's
// resolveCapabilityFetchConfluenceConfig. The bodies look identical, but the
// gates are deliberately different: that one is additionally gated on
// FQPO_ENABLE_CAPABILITY_FETCH because it runs inside ordinary phase-2.5 and
// refine runs, which must stay inert until an operator opts in. This canary's
// opt-in IS its invocation — you ran it on purpose — so it intentionally
// ignores that flag. Merging them would silently re-gate the canary on a flag
// it must not honor, and the canary would go quiet exactly when someone runs
// it to find out whether live fetching works.
function resolveCanaryConfluenceConfig(env) {
  try {
    return resolveConfluenceReadConfig({ envConfig: env })
  } catch {
    return null
  }
}

// I/O edge: the canary's effective env, layering the main-worktree `.env`
// UNDER process.env (env vars win). Issue #366: the canary used to read
// process.env only, so in a linked worktree where the gitignored `.env` never
// reached the shell it spurious-printed CANARY_SKIPPED. loadDotenv now resolves
// `.env` from the main-worktree root (lib/env.mjs), so the key is found even
// when the worktree shell never exported it. `load` is injectable so the merge
// is proven offline (canaryCapabilityFetch.test.mjs) rather than only live.
export function loadCanaryEnv({ processEnv = process.env, load = loadDotenv } = {}) {
  return mergeConfig(processEnv, load())
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = loadCanaryEnv()
  runCanaryCapabilityFetch({ env, confluenceConfig: resolveCanaryConfluenceConfig(env) })
    .then((exitCode) => { process.exitCode = exitCode })
}

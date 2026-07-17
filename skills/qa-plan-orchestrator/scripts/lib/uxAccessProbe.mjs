// UX access probe — the phase-0.5 / refine browser leg (ADR 0026, which also records the
// transport this supersedes).
//
// Phase 0.5 is a deterministic script step and the claude-in-chrome MCP is an agent-side
// tool, so a script simply cannot reach the operator's Chrome. This edge therefore
// DISPATCHES a probe subagent (tier 1 = reuse the logged-in Chrome via MCP, tier 2 = open a
// headed browser on a persistent profile for a manual login) and reads back the markers it
// wrote. The orchestrator attaches no debug port of its own — ADR 0026 §1.
//
// Returns the SAME { probe, failure } shape the retired edge did, so uxPreflight.mjs's pure
// decision core, the shared HALT_UX_PREFLIGHT renderer, and refineUxGate's probeFn seam are
// all untouched by the transport swap.
//
// The P0 lesson from the retired edge is preserved: a failure NEVER resolves to a bare null
// probe (indistinguishable from a genuine login wall, which sent operators toward the wrong
// remediation forever). Every failure carries a reason string naming the true cause.
import { readFile, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { runSingleAgent } from './spawnAgents.mjs'
import { buildUxAccessProbePrompt } from './promptBuilders.mjs'
import { nowCompactTimestamp } from './workflowState.mjs'

// The probe artifact lives at the run-dir ROOT, never under context/. context/ is the
// evidence scope: buildRefineEvidenceManifest hashes every file in it, so a probe landing
// there would count as changed evidence and a genuinely no-op --refine would stop reporting
// REFINE_NOOP. The root is also outside the /figma/i capture-arrival family, so the probe
// can never be mistaken for an arrived capture. (refineUxGate's recapture archive already
// uses the root for exactly these two reasons.)
export function probeOutputPath(runDir, featureId) {
  return join(runDir, `ux_access_probe_${featureId}.json`)
}

// The tier-2 browser profile: outside the repo (it holds Figma auth cookies) and shared
// across features (one login should serve every feature). ADR 0026 §5.
export function resolveProfileDir(env = process.env) {
  const home = env.QA_SKILLS_HOME || join(env.HOME || homedir(), '.qa-skills')
  return join(home, 'ux-browser-profile')
}

const stripFence = (raw) => raw.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '')

// The orchestrator loop writes a subagent's RESPONSE over its output_file (SKILL.md,
// "Resume / re-emit handshake"), so this text may arrive fenced, or as a JSON object with
// prose wrapped around it. Recover the object in both cases; anything with no object at all
// is a genuine probe-invalid. Recovery cannot manufacture a pass — the object still has to
// carry reached:true and real markers for decidePreflight to authenticate it.
const MAX_EXTRACTION_ATTEMPTS = 20
function parseLoosely(text) {
  try {
    return JSON.parse(stripFence(text))
  } catch { /* fall through to object extraction */ }

  // Try each '{' as a start, not just the first. The likeliest prose is an agent quoting the
  // marker snippet — `() => { ... }` — back at us before its JSON; anchoring on the FIRST
  // '{' would land inside that arrow function and fail, halting a genuinely authenticated
  // session as probe-invalid. Attempts are capped so a brace-heavy dump cannot spin.
  const last = text.lastIndexOf('}')
  if (last === -1) return undefined
  let attempts = 0
  for (let i = text.indexOf('{'); i !== -1 && i < last && attempts < MAX_EXTRACTION_ATTEMPTS; i = text.indexOf('{', i + 1)) {
    attempts += 1
    try {
      return JSON.parse(text.slice(i, last + 1))
    } catch { /* this '{' was not the object's start — try the next */ }
  }
  return undefined
}

// Pure: probe-agent JSON text → { probe, failure }. A reached login wall is a PROBE, not a
// failure — decidePreflight is what calls it unauthenticated, and the halt renderer needs
// the distinction to print the right reason.
export function parseProbeResult(raw) {
  const text = String(raw || '').trim()
  if (!text) return { probe: null, failure: 'probe-empty: the probe agent wrote no result' }

  const parsed = parseLoosely(text)
  if (parsed === undefined || parsed === null || typeof parsed !== 'object') {
    return { probe: null, failure: `probe-invalid: no JSON probe object in the agent's result (got: ${text.slice(0, 80)})` }
  }

  const tier = String(parsed.tier || 'unknown')

  // reached is checked FIRST so a wall the probe DID reach is diagnosed as a login wall
  // rather than "never reached" — but ONLY for a well-formed reached object. Both guards
  // below are load-bearing: without them a partial or self-contradictory object scores as
  // AUTHENTICATED, which silently builds a whole QA plan from a login wall (or from a page
  // that never rendered at all). That is the worst failure this module has.
  if (parsed.reached === true) {
    // The prompt contracts failure:null whenever reached is true, so a failure here means
    // the agent contradicted itself ("reached the page" + "the eval never ran"). Never
    // discard it and trust the markers it sits next to.
    if (parsed.failure) {
      return { probe: null, failure: `probe-invalid: ${tier} reported reached:true and a failure together — ${parsed.failure}` }
    }
    // The snippet ALWAYS returns all three markers, so an absent one means the agent did
    // not really run it. Coercing them (|| '' / Boolean(undefined)) would default two of
    // evaluateAuthMarkers' three login-wall markers to "not a wall".
    const wellFormed = typeof parsed.pathname === 'string'
      && typeof parsed.hasEmailInput === 'boolean'
      && typeof parsed.bodyText === 'string'
    if (!wellFormed) {
      return { probe: null, failure: `probe-invalid: ${tier} reported reached:true without the full marker set (pathname/hasEmailInput/bodyText)` }
    }
    return {
      probe: { pathname: parsed.pathname, hasEmailInput: parsed.hasEmailInput, bodyText: parsed.bodyText },
      failure: null,
    }
  }

  if (parsed.failure) return { probe: null, failure: `${tier}: ${parsed.failure}` }
  return { probe: null, failure: `${tier}: the probe never reached the design (reached=false, no cause given)` }
}

// Archives the artifact away, falling back to deleting it. Returns true only when the
// artifact is definitely gone from `path`. Single-use is load-bearing (ADR 0026 §3):
// runSingleAgent's readiness check short-circuits dispatch on ANY non-empty output file, so
// a surviving probe is re-read by every later --resume — a stale "login wall" would re-halt
// forever even after the operator logged in, and a stale "authenticated" would let the gate
// pass with no live session at all.
let archiveSeq = 0
async function retireArtifact(path, runDir) {
  const stamp = `${nowCompactTimestamp()}_${process.pid}_${archiveSeq++}` // unique: nowCompactTimestamp is only second-resolution
  try {
    await rename(path, join(runDir, `ux_access_probe_pre-decision_${stamp}.json`))
    return true
  } catch (err) {
    console.warn(`[uxAccessProbe] could not archive ${path} (${err?.message || err}) — removing it instead`)
  }
  try {
    await unlink(path)
    return true
  } catch (err) {
    if (err && err.code === 'ENOENT') return true
    console.warn(`[uxAccessProbe] could not remove ${path}: ${err?.message || err}`)
    return false
  }
}

// I/O: consume the probe artifact, retiring it before the caller decides anything.
// Returns one of:
//   { kind: 'absent' }           nothing to consume (or blank — matching
//                                readExistingOutputIfReady's own trim-before-ready check,
//                                so a 0-byte artifact dispatches instead of halting)
//   { kind: 'raw', raw }         text for parseProbeResult
//   { kind: 'failure', failure } could not be consumed at all; the reason names the TRUE
//                                cause so the halt never masquerades as a login wall
async function consumeProbeArtifact(runDir, featureId) {
  const path = probeOutputPath(runDir, featureId)
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return { kind: 'absent' }
    // Not ENOENT (EACCES, EISDIR, …): the artifact exists but cannot be read. Surfaced as a
    // value, not a throw, so the gate still halts at exit 3 with the true cause instead of
    // crashing the phase with a generic exit 1. Retire it anyway — an unreadable artifact
    // left in place blocks every later dispatch just as a stale one does.
    const failure = `probe-unreadable: ${path} (${err?.code || err?.message || 'error'})`
    console.warn(`[uxAccessProbe] ${failure}`)
    await retireArtifact(path, runDir)
    return { kind: 'failure', failure }
  }

  if (!(await retireArtifact(path, runDir))) {
    // Neither archived nor deleted: the next --resume would re-read this exact artifact.
    // Returning its content would either re-halt forever with a login-wall reason the
    // operator cannot act on, or — worse — pass the gate on a stale "authenticated" probe
    // with no live session. Name the wedge instead.
    const failure = `probe-unconsumable: ${path} survived both archive and delete; remove it by hand, then re-run with --resume`
    console.warn(`[uxAccessProbe] ${failure}`)
    return { kind: 'failure', failure }
  }

  return raw.trim() ? { kind: 'raw', raw } : { kind: 'absent' }
}

// Returns a reason string when the bridge reported a failed run, else null. Non-orchestrator
// bridges never throw — spawnAgents catches everything and returns { status: 'failed', error }
// — so dropping the result would surface a bridge timeout / missing CLI / spawn ENOENT as the
// generic "agent returned without writing <path>", exactly the wrong-cause class ADR 0026
// forbids.
async function defaultDispatch({ featureId, prompt, outputPath, phaseId }) {
  const result = await runSingleAgent(`ux-access-probe-${featureId}`, prompt, outputPath, { phaseId })
  if (result && result.status === 'failed') {
    return `probe agent failed: ${result.error?.message || result.error || 'unknown error'}`
  }
  return null
}

// Edge. Under SPAWN_BRIDGE=orchestrator the dispatch throws OrchestratorSpawnSignal, which
// runPhase.mjs's main guard relays as SPAWN_MANIFEST + exit 0; control returns here on
// --resume, when the artifact exists and is consumed above.
export async function probeUxAccess(figmaUrl, runDir, featureId, deps = {}) {
  const { dispatchFn = defaultDispatch, env = process.env, phaseId = 'phase0_5' } = deps

  const existing = await consumeProbeArtifact(runDir, featureId)
  if (existing.kind === 'failure') return { probe: null, failure: existing.failure }
  if (existing.kind === 'raw') return parseProbeResult(existing.raw)

  const outputPath = probeOutputPath(runDir, featureId)
  const prompt = buildUxAccessProbePrompt({
    figmaUrl,
    outputPath,
    profileDir: resolveProfileDir(env),
    tier: env.FQPO_UX_TIER === 'browser' ? 'browser' : 'auto',
  })
  const dispatchFailure = await dispatchFn({ featureId, figmaUrl, prompt, outputPath, runDir, phaseId })

  const written = await consumeProbeArtifact(runDir, featureId)
  if (written.kind === 'failure') return { probe: null, failure: written.failure }
  if (written.kind === 'absent') {
    // Prefer the bridge's own cause over the generic "wrote nothing".
    const failure = dispatchFailure
      ? `probe-missing: ${dispatchFailure}`
      : `probe-missing: the probe agent returned without writing ${outputPath}`
    console.warn(`[uxAccessProbe] ${failure}`)
    return { probe: null, failure }
  }
  return parseProbeResult(written.raw)
}

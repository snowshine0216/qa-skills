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
import { runSingleAgent } from '../spawnAgents.mjs'
import { buildUxAccessProbePrompt } from '../promptDrafting/uxAccessProbePrompt.mjs'
import { nowCompactTimestamp } from '../workflowState/workflowStateDefaults.mjs'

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
const MAX_CANDIDATES = 50
const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

// Scans out each balanced, top-level {...} span. String-aware, so braces inside quoted
// bodyText don't skew the depth count. Each span is delimited by its OWN closing brace —
// anchoring candidates on the text's last '}' instead would mean only the final object could
// ever parse, silently hard-selecting it.
function extractObjectSpans(text) {
  const spans = []
  let depth = 0
  let start = -1
  let inStr = false
  let esc = false
  for (let i = 0; i < text.length && spans.length < MAX_CANDIDATES; i += 1) {
    const c = text[i]
    if (inStr) {
      if (esc) esc = false
      else if (c === '\\') esc = true
      else if (c === '"') inStr = false
      continue
    }
    if (c === '"') inStr = true
    else if (c === '{') { if (depth === 0) start = i; depth += 1 }
    else if (c === '}' && depth > 0) {
      depth -= 1
      if (depth === 0 && start !== -1) { spans.push(text.slice(start, i + 1)); start = -1 }
    }
  }
  return spans
}

// The prompt contracts "the JSON object alone", so the strict parse is the expected path.
// Recovery exists only because the orchestrator writes an agent's RESPONSE over output_file
// and agents fence or narrate. Recovery must never GUESS between objects: an agent that
// reports a login wall and then helpfully shows what an authenticated result would look like
// hands us two well-formed objects, and picking the wrong one passes the gate on a wall.
// Ambiguity therefore halts.
// Returns { parsed } | { error }.
function parseLoosely(text) {
  try {
    const direct = JSON.parse(stripFence(text))
    if (isPlainObject(direct)) return { parsed: direct }
  } catch { /* fall through to recovery */ }

  // Only objects that actually carry `reached` are probe results; prose braces, `{}`, and
  // quoted snippets are not, and must not displace the real one.
  const candidates = extractObjectSpans(text)
    .map((span) => { try { return JSON.parse(span) } catch { return undefined } })
    .filter((o) => isPlainObject(o) && Object.prototype.hasOwnProperty.call(o, 'reached'))

  if (candidates.length === 1) return { parsed: candidates[0] }
  if (candidates.length > 1) {
    return { error: `the agent emitted ${candidates.length} probe objects; the contract is one JSON object alone, and guessing between them could pass the gate on a login wall` }
  }
  return { error: `no JSON probe object in the agent's result (got: ${text.slice(0, 80)})` }
}

// Pure: probe-agent JSON text → { probe, failure }. A reached login wall is a PROBE, not a
// failure — decidePreflight is what calls it unauthenticated, and the halt renderer needs
// the distinction to print the right reason.
export function parseProbeResult(raw) {
  const text = String(raw || '').trim()
  if (!text) return { probe: null, failure: 'probe-empty: the probe agent wrote no result' }

  const { parsed, error } = parseLoosely(text)
  if (error) return { probe: null, failure: `probe-invalid: ${error}` }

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

// nowCompactTimestamp is only second-resolution, so two archives in the same second would
// collide; pid + sequence makes each claim's destination unique.
let archiveSeq = 0
const archiveName = () => `ux_access_probe_pre-decision_${nowCompactTimestamp()}_${process.pid}_${archiveSeq++}.json`

// I/O: claim the probe artifact by RENAMING it away, then read the claimed copy.
//
// Rename-before-read (not read-then-archive) is deliberate. rename is atomic, so it is the
// single-use retirement (ADR 0026 §3) and the concurrency guard in one step:
//   - Crash anywhere after the claim leaves nothing at the original path, so the next
//     --resume dispatches a fresh probe. Reading first and crashing before the archive would
//     strand a stale artifact — a stale "login wall" re-halts forever with remediation that
//     cannot work, and a stale "authenticated" passes the gate with no live session at all.
//   - Two phase-0.5 runs on one runDir cannot both consume it: one rename wins, the loser
//     gets ENOENT and dispatches its own probe instead of double-reading this one.
//
// Returns one of:
//   { kind: 'absent' }           nothing to claim (or blank — matching
//                                readExistingOutputIfReady's own trim-before-ready check,
//                                so a 0-byte artifact dispatches instead of halting)
//   { kind: 'raw', raw }         text for parseProbeResult
//   { kind: 'failure', failure } claimed-but-unusable; the reason names the TRUE cause so the
//                                halt never masquerades as a login wall
async function consumeProbeArtifact(runDir, featureId) {
  const path = probeOutputPath(runDir, featureId)
  const claimed = join(runDir, archiveName())

  try {
    await rename(path, claimed)
  } catch (err) {
    if (err && err.code === 'ENOENT') return { kind: 'absent' }
    // The artifact exists but cannot be claimed (EACCES, EXDEV, …). Never read it: an
    // artifact we cannot retire would be re-read by every later --resume. Try to delete it
    // so the run can recover on its own; if even that fails, name the wedge.
    console.warn(`[uxAccessProbe] could not claim ${path} (${err?.code || err?.message || err}) — removing it instead`)
    try {
      await unlink(path)
    } catch (unlinkErr) {
      if (!unlinkErr || unlinkErr.code !== 'ENOENT') {
        const failure = `probe-unconsumable: ${path} survived both archive and delete; remove it by hand, then re-run with --resume`
        console.warn(`[uxAccessProbe] ${failure}`)
        return { kind: 'failure', failure }
      }
    }
    return { kind: 'absent' }
  }

  try {
    const raw = await readFile(claimed, 'utf8')
    return raw.trim() ? { kind: 'raw', raw } : { kind: 'absent' }
  } catch (err) {
    // Claimed but unreadable (e.g. a directory was sitting at the path). Surfaced as a value
    // rather than a throw so the gate halts at exit 3 with the true cause instead of
    // crashing the phase with a generic exit 1. It is already retired, so the next --resume
    // dispatches cleanly.
    const failure = `probe-unreadable: ${path} (${err?.code || err?.message || 'error'})`
    console.warn(`[uxAccessProbe] ${failure}`)
    return { kind: 'failure', failure }
  }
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

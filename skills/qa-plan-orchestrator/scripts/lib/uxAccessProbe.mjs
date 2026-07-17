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
function parseLoosely(text) {
  try {
    return JSON.parse(stripFence(text))
  } catch { /* fall through to object extraction */ }
  const first = text.indexOf('{')
  const last = text.lastIndexOf('}')
  if (first === -1 || last <= first) return undefined
  try {
    return JSON.parse(text.slice(first, last + 1))
  } catch {
    return undefined
  }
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
  // reached is checked FIRST: a reached page is a probe even if the agent also left a
  // diagnostic in `failure` (e.g. "tier 1 had no browser, used tier 2"). Letting `failure`
  // win there would report a login wall it DID reach as "never reached" — the exact
  // misdiagnosis the reason line exists to prevent.
  if (parsed.reached === true) {
    return {
      probe: {
        pathname: String(parsed.pathname || ''),
        hasEmailInput: Boolean(parsed.hasEmailInput),
        bodyText: String(parsed.bodyText || ''),
      },
      failure: null,
    }
  }
  if (parsed.failure) return { probe: null, failure: `${tier}: ${parsed.failure}` }
  return { probe: null, failure: `${tier}: the probe never reached the design (reached=false, no cause given)` }
}

// I/O: consume the probe artifact and archive it in one step. Single-use is load-bearing
// (ADR 0026 §3): runSingleAgent's readiness check short-circuits dispatch on ANY non-empty
// output file, so a retained "unauthenticated" probe would re-halt every later --resume even
// after the operator logged in.
//
// Returns the raw text, or null when there is nothing to consume. Blank counts as nothing,
// matching readExistingOutputIfReady's own trim-before-deciding — otherwise a 0-byte
// artifact would halt the round without ever dispatching a probe.
async function consumeProbeArtifact(runDir, featureId) {
  const path = probeOutputPath(runDir, featureId)
  let raw = null
  try {
    raw = await readFile(path, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    // Not ENOENT (EACCES, EISDIR, …): the artifact exists but cannot be read. Surfacing
    // this as a value rather than a throw keeps the gate's contract — every browser-side
    // failure resolves to a { probe: null, failure } and halts at exit 3 with the true
    // cause, instead of crashing the phase with a generic exit 1.
    console.warn(`[uxAccessProbe] unreadable probe artifact ${path}: ${err?.message || err}`)
    return `{"tier":"unknown","reached":false,"failure":"probe artifact unreadable: ${err?.code || 'error'}"}`
  }

  // Archive BEFORE the decision, and make sure it is really gone: a surviving artifact
  // would be re-read by every later --resume and re-halt forever (ADR 0026 §3).
  try {
    await rename(path, join(runDir, `ux_access_probe_pre-decision_${nowCompactTimestamp()}.json`))
  } catch (err) {
    console.warn(`[uxAccessProbe] could not archive ${path} (${err?.message || err}) — removing it instead`)
    try {
      await unlink(path)
    } catch (unlinkErr) {
      if (!unlinkErr || unlinkErr.code !== 'ENOENT') {
        console.warn(`[uxAccessProbe] could not remove ${path} (${unlinkErr?.message || unlinkErr}) — a later --resume may re-read this stale probe`)
      }
    }
  }
  return raw.trim() ? raw : null
}

async function defaultDispatch({ featureId, prompt, outputPath, phaseId }) {
  await runSingleAgent(`ux-access-probe-${featureId}`, prompt, outputPath, { phaseId })
}

// Edge. Under SPAWN_BRIDGE=orchestrator the dispatch throws OrchestratorSpawnSignal, which
// runPhase.mjs's main guard relays as SPAWN_MANIFEST + exit 0; control returns here on
// --resume, when the artifact exists and is consumed above.
export async function probeUxAccess(figmaUrl, runDir, featureId, deps = {}) {
  const { dispatchFn = defaultDispatch, env = process.env, phaseId = 'phase0_5' } = deps

  const existing = await consumeProbeArtifact(runDir, featureId)
  if (existing !== null) return parseProbeResult(existing)

  const outputPath = probeOutputPath(runDir, featureId)
  const prompt = buildUxAccessProbePrompt({
    figmaUrl,
    outputPath,
    profileDir: resolveProfileDir(env),
    tier: env.FQPO_UX_TIER === 'browser' ? 'browser' : 'auto',
  })
  await dispatchFn({ featureId, figmaUrl, prompt, outputPath, runDir, phaseId })

  const written = await consumeProbeArtifact(runDir, featureId)
  if (written === null) {
    const failure = `probe-missing: the probe agent returned without writing ${outputPath}`
    console.warn(`[uxAccessProbe] ${failure}`)
    return { probe: null, failure }
  }
  return parseProbeResult(written)
}

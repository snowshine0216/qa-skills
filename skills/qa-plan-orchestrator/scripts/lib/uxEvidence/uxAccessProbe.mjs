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
import { UX_PROBE_AGENT_NAME } from '../spawn/agentNames.mjs'
import { buildUxAccessProbePrompt } from '../promptDrafting/uxAccessProbePrompt.mjs'
import { nowCompactTimestamp } from '../workflowState/workflowStateDefaults.mjs'
import { parseProbeResult } from './probeResultParser.mjs'
import { recordRelocation } from '../trace/relocationTrace.mjs'

// Re-exported so the existing import path (pinned by
// scripts/test/uxEvidence/uxAccessProbe.test.mjs's "parseProbeResult (pure)"
// describe block) keeps working — the implementation itself moved to
// probeResultParser.mjs (batch-6), a pure JSON-recovery module with no I/O,
// env, or clock dependency, so it can be extracted and tested standalone.
export { parseProbeResult } from './probeResultParser.mjs'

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
async function consumeProbeArtifact(runDir, featureId, phaseId) {
  const path = probeOutputPath(runDir, featureId)
  const claimed = join(runDir, archiveName())

  try {
    await rename(path, claimed)
    await recordRelocation(runDir, phaseId, path, claimed)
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
async function defaultDispatch({ featureId, prompt, outputPath, phaseId, runDir }) {
  const result = await runSingleAgent(`ux-access-probe-${featureId}`, prompt, outputPath, { phaseId, runDir, agentName: UX_PROBE_AGENT_NAME })
  if (result && result.status === 'failed') {
    return `probe agent failed: ${result.error?.message || result.error || 'unknown error'}`
  }
  return null
}

// Edge. Under orchestrator dispatch the dispatch throws OrchestratorSpawnSignal, which
// runPhase.mjs's main guard relays as SPAWN_MANIFEST + exit 0; control returns here on
// --resume, when the artifact exists and is consumed above.
export async function probeUxAccess(figmaUrl, runDir, featureId, deps = {}) {
  const { dispatchFn = defaultDispatch, env = process.env, phaseId = 'phase0_5' } = deps

  const existing = await consumeProbeArtifact(runDir, featureId, phaseId)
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

  const written = await consumeProbeArtifact(runDir, featureId, phaseId)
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

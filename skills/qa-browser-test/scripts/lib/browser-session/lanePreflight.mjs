// skills/qa-browser-test/scripts/lib/browser-session/lanePreflight.mjs
// Pure Stage-5.5 lane-preflight command builders + fallback decision. The orchestrator
// (live-golden run) executes the commands; this module only builds them and decides the
// outcome from observed confirmations. No I/O. (§6.1 / §8.)

import { scratchPrefix } from './sessionName.mjs'

// `buildEditorOpenCommands` / `buildSaveAsProbeCommands` — the Stage-5.5 hand-open builders
// that emitted `playwright-cli -s=<lane> open <editUrl>` argv for the ORCHESTRATOR to paste —
// are RETIRED. No production caller ever invoked them (repo-wide grep: only this module's own
// tests, historical docs/ plans, and SKILL.md's prose named them), so the orchestrator was the
// executor, and SKILL.md ran that step BEFORE `ensure-lanes-authed` — the first and only thing
// that refuses an over-budget session name. A run whose feature segment exceeds
// MAX_SESSION_FEATURE_LENGTH therefore got its lane browsers opened here in the silent
// half-failed state (`open` dies with listen EINVAL, nothing binds, `playwright-cli list` keeps
// reporting status:open) one step ahead of the guard.
//
// Retired rather than guarded, because `ensureLanesAuthed` ALREADY opens every one of those
// same lane sessions in code — `authenticateLane` runs `list` / `open` / `goto` per lane — and
// its names come from `buildAuthPlan` -> `laneTargetSession` -> `assertSessionNameFits`, which
// refuses the WHOLE plan before the first CLI call rather than leaving an orphan browser
// behind. Guarding the hand-open would have added a second way to open the same browsers and a
// second place to remember the budget; deleting it makes lane auth the first and only thing
// that opens a lane, so every lane open sits behind the one budget check by construction.
// Same disposition and the same evidence as Task 9's buildLaneAuthBlock/
// buildEnsureLanesAuthedBlock, retired from this very module for this very reason.
//
// What did NOT come with them: `decidePreflightOutcome` below. It opens nothing, and its shape
// is still read by live code (`derivePhase2PromptOpts`, `planEndOfRunScratchGc` via
// `run.preflight`). Note, though, that NOTHING IN THIS REPO WRITES `run.preflight` — so its
// `persistenceProbeEnabled` signal is `false` in every run that has ever executed, and the
// degraded-lane count it computes has nowhere to go. That is a real, separate gap; it is
// recorded here rather than absorbed, because closing it means deciding where a live
// observation enters the pipeline, which is a design question of its own.

// Pure: end-of-run GC command-builder for scratch objects (Phase-2 §8).
// Returns the playwright-cli call(s) a live orchestrator runs at end-of-run to list
// dashboards and delete any matching the qa-<run>-scratch- prefix (orphans from
// delete-failed / zombie mid-Save-As). Prefix-scoped so it can NEVER touch lane
// sessions or the canonical object.
//
// Plan-D wiring (now landed): runExecution's end-of-run branch calls this builder via
// phase2Wiring.planEndOfRunScratchGc and persists the commands to scratch_gc.json for the
// live orchestrator to execute (only when the persistence probe ran). EXECUTING the commands
// still needs a live browser, so it stays a hand-off artifact, not an inline call. The GC is
// idempotent + prefix-scoped: no-op when no scratch objects matching the prefix exist.
export function buildScratchGcCommands(runDir) {
  const prefix = scratchPrefix(runDir)
  return [
    ['playwright-cli', 'eval', `/* GC: list dashboards; delete all whose name starts with "${prefix}" */`],
  ]
}

// Pure: decide the lane count + persistence-probe flag from observed confirmations.
//   - editorsConfirmed < requestedLanes -> fall back to max(1, editorsConfirmed), reported
//   - saveAsConfirmed < 2               -> persistence probe disabled, reported
// Never silent: a degraded outcome always carries a reason.
export function decidePreflightOutcome({ requestedLanes, editorsConfirmed, saveAsConfirmed }) {
  const lanes = Math.max(1, Math.min(requestedLanes, editorsConfirmed))
  const editorDegraded = editorsConfirmed < requestedLanes
  const persistenceProbeEnabled = saveAsConfirmed >= 2
  const reasons = [
    editorDegraded ? `only ${editorsConfirmed}/${requestedLanes} concurrent editors confirmed — falling back to ${lanes} lane(s)` : null,
    !persistenceProbeEnabled ? `only ${saveAsConfirmed}/2 concurrent Save-As confirmed — Phase-2 persistence probe disabled` : null,
  ].filter(Boolean)
  return {
    lanes,
    persistenceProbeEnabled,
    degraded: reasons.length > 0,
    reason: reasons.length > 0 ? reasons.join('; ') : null,
  }
}

// ── Workstream B (#2/#3, BCIN-8171): first-class per-lane auth + liveness ─────
//
// The run's lanes shared one authenticated session and corrupted each other because the
// skill never authenticated the per-lane sessions, and an Agent-tool subagent does not
// reliably inherit the orchestrator's shell env, so it cannot log its own lane in. The fix
// (Task 9, checklist 3, A6) authenticates each DISTINCT lane session via the `ensure-lanes-authed`
// DIRECT I/O verb (`ensureLanesAuthed.mjs`) — run by the orchestrator, which has the env —
// BEFORE dispatch, so each subagent inherits an already-authenticated lane and never needs
// credentials. Distinct accounts per lane also avoid the ~5-failed-login MSTR lockout and
// the server-side per-user state bleed between same-user sessions. Only the pure var-name
// helper (`laneCredEnvVars`) lives here now; the decision/auth I/O live in `laneAuth.mjs` /
// `ensureLanesAuthed.mjs`.

// Pure: the env-var names holding lane k's credentials (k 1-based). run.sh exports a
// distinct account per lane as QA_LANE_<k>_USER / QA_LANE_<k>_PASS. Completeness/duplicate
// validation and the loud serial fallback when a lane's vars are missing live in
// `resolveLaneAccounts` (laneAuth.mjs) — this helper only names the var pair, never decides
// a fallback.
export function laneCredEnvVars(k) {
  if (!Number.isInteger(k) || k < 1) {
    throw new Error(`laneCredEnvVars: lane index must be a positive integer, got ${k}`)
  }
  return { userVar: `QA_LANE_${k}_USER`, passVar: `QA_LANE_${k}_PASS` }
}

// `laneLoginStanza` / `buildLaneAuthBlock` / `buildEnsureLanesAuthedBlock` (the prompt-text
// bash builders an Agent-tool subagent had to execute — including laneLoginStanza's SILENT
// per-lane fallback to the shared QA_LIBRARY_DEFAULT_USER/PASS account, the exact bug that
// let "parallel" lanes quietly share one account and corrupt each other's server-side
// per-user state) are RETIRED as of Task 9 (checklist 3, A6). No production caller ever
// invoked them (only this module's own tests and stale prose referenced them by name). Their
// real logic now lives in the `ensure-lanes-authed` DIRECT I/O verb —
// `ensureLanesAuthed.mjs` (execution) + `resolveLaneAccounts`/`formatLaneFallbackWarning` in
// `laneAuth.mjs` (the loud missing/duplicate-account decision) — which fails LOUD to one
// serial lane instead of ever silently sharing an account across parallel lanes. See
// SKILL.md's Stage 6 Parallel Dispatch section.

// Pure: does a scenario result look like an idle-lapse login-page block rather than a real
// product block? A lapsed pre-authed lane bounces to the login page on its next hard nav
// and the unit BLOCKS; the orchestrator auto-resets/re-queues these so an idle lapse never
// masquerades as a product BLOCKED verdict (#3).
const LOGIN_BLOCK_SIGNATURE = /login\s*page|loginpage|\/auth\/ui\/|logged\s*out|session (?:expired|lapsed)|not (?:authenticated|logged in)/i
export function isLoginPageBlock(result) {
  if (!result || result.status !== 'blocked') return false
  const haystacks = []
  if (Array.isArray(result.errors)) {
    for (const e of result.errors) {
      if (typeof e === 'string') haystacks.push(e)
      else if (e && typeof e === 'object') haystacks.push(String(e.message ?? ''), String(e.code ?? ''), String(e.evidence ?? ''))
    }
  }
  if (typeof result.evidence === 'string') haystacks.push(result.evidence)
  if (typeof result.notes === 'string') haystacks.push(result.notes)
  return haystacks.some((h) => LOGIN_BLOCK_SIGNATURE.test(h))
}

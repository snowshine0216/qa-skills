// skills/qa-browser-test/scripts/lib/browser-session/lanePreflight.mjs
// What survives of the Stage-5.5 lane preflight: the pure lane-credential var namer and the
// idle-lapse login-block classifier. The Stage-5.5 preflight ITSELF is fully retired — the
// hand-open builders (Task 9) and now the outcome decision + scratch GC (eleventh pass). No I/O.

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
// `decidePreflightOutcome` and `buildScratchGcCommands` are RETIRED as of the eleventh pass,
// and with them the whole `run.preflight` channel: the `preflight` parameter on
// `derivePhase2PromptOpts`, `planEndOfRunScratchGc`, `renderPersistenceProbeBlock`,
// `scenarioPersists`, and `scratchPrefix`/`deriveScratchObjectName`.
//
// The tenth pass filed this as "wired, never fed": two consumers read `run.preflight` and a
// comment claimed a LIVE preflight populated it, but no code path ever assigned it. Measured,
// not reasoned — across all 182 `run.json` on this host the key is present in ZERO, and
// rebuilding all 153 scenario prompts of the BCED-4819 xverify run through the production
// path (derivePhase2PromptOpts -> buildScenarioPrompt) yields the persistence probe block in
// ZERO of them.
//
// Retired, not fed, because the retirement rule is satisfied for BOTH halves of what it
// decided — something else already does each job, in code, behind the guard:
//
//   - The degraded-LANE half. `ensureLanesAuthed` already decides the effective lane count
//     from real state: `resolveLaneAccounts` (laneAuth.mjs) falls LOUD to one serial lane on
//     missing/duplicate lane accounts, and `assertSessionNameFits` refuses the whole plan
//     before the first CLI call. `decidePreflightOutcome`'s count was computed from a number
//     a human typed and consumed by nothing.
//
//   - The PERSISTENCE half. `scenarioPersists` gated the probe on the scenario's own save
//     steps, and in the one real corpus exactly 2 of 115 dispatched scenarios matched —
//     scenario-72 and scenario-74 of BCED-4819. Both ALREADY carry the assertion the probe
//     would have added, in the plan's own steps: "save the dashboard, reload, and re-read"
//     and "save, close, and reopen from a fresh session and re-read". The plan text reaches
//     the executor through the same prompt, off the same disk. The dirty-flag half is
//     additionally covered by the C1 invariant oracle — the reservoir article
//     `xf_post_save_dirty_flag_clearing_atomic_with_persistence` is emitted as 6 APPLIED
//     invariants into real `invariants.json` files, on the one Phase-2 channel that IS fed at
//     both ends.
//
// The probe's isolation premise is also gone: it Save-As'd a scratch copy so concurrent
// same-account lanes could not corrupt the canonical object, and lanes now hold DISTINCT
// accounts by construction (Workstream B, below). The one real persistence defect this area
// ever found — BCED-4819 xverify, "Ctrl+S reported success but a fresh reload showed only 26
// pages" — was found by a hand-driven probe whose prompt contained none of this code's text,
// and its lesson lives on where it belongs: in the plan-authoring knowledge, and in the
// `Ctrl+S is unreliable, use the File menu` repo memory.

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

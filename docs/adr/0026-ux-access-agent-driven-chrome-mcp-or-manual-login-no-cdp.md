# UX page access is agent-driven — reuse the operator's Chrome via MCP, else a manual-login browser

The phase-0.5 UX-evidence gate and the `--refine` step-0.5 gate (ADR-0016) reach the design through an
**agent-dispatched access probe** with two tiers. The orchestrator no longer launches, attaches to, or
pre-checks a debug-port Chrome of its own: `skills/qa-plan-orchestrator/scripts/lib/figmaCapture.mjs`
(the debug-port pre-check plus `playwright-cli attach` edge, and its `FQPO_CDP_URL` knob) is **deleted**
and replaced by `uxAccessProbe.mjs`.

This ADR amends ADR-0016 §"Why an arrival-first gate that mirrors phase 0.5", whose closing sentences
name a "live CDP probe" as the no-arrival fallback. That paragraph's *architecture* stands unchanged —
arrival-before-probe, one shared renderer, the `FQPO_ALLOW_PROVISIONAL_UX` escape — only the transport
named in it is superseded by the two tiers below.

## Decision

### 1. Two tiers, both agent-side; the orchestrator attaches no debug port

- **Tier 1 — reuse the operator's already-authenticated Chrome via the `claude-in-chrome` MCP.**
  `list_connected_browsers` → `select_browser` → `navigate <figma-url>` → evaluate the login-wall
  markers. This is the common case: the operator's everyday Chrome is usually already signed into Figma,
  so there is nothing to log into and nothing to launch.
- **Tier 2 — open a browser and ask the operator to log in by hand.**
  `playwright-cli -s=qa-ux open <figma-url> --headed --persistent --profile=<profile-dir>` opens a real
  window the operator can type into; the probe then evaluates the same markers. Unauthenticated (the
  guaranteed first-time state) → `HALT_UX_PREFLIGHT`, exit 3, remediation = "log in in that window, then
  re-run with `--resume`".

Tier 1 is attempted first and falls through to tier 2 on any error. `FQPO_UX_TIER=browser` forces tier 2
outright, for machines with no extension installed (see Consequences).

### 2. The probe is an agent dispatch, because phase 0.5 cannot be one

Phase 0.5 is a deterministic script step (`runPhase.mjs`), and the chrome MCP is an agent-side tool — a
script cannot call it. So `probeUxAccess` dispatches a probe subagent via `runSingleAgent` and reads back
a marker JSON, exactly as the refine leg's `defaultDispatchRecapture` already re-dispatches the phase-1
capture. Under `SPAWN_BRIDGE=orchestrator` this throws `OrchestratorSpawnSignal`, which `runPhase.mjs`'s
main guard already relays as `SPAWN_MANIFEST` + exit 0; the decision is made on the `--resume` pass.

This keeps every seam that made the gate reviewable: the probe returns the same `{ probe, failure }`
shape, so the pure decision core (`uxPreflight.mjs` — `decidePreflight`, `evaluateAuthMarkers`,
`stampProvisional`), the shared `HALT_UX_PREFLIGHT` renderer, the arrival-before-probe recognizer, the
`probeFn` dep-injection seam in `refineUxGate.mjs`, and the exit-code map (3 UX / 4 parse / 5 routing)
are all untouched.

### 3. The probe artifact is single-use, and lives outside `context/`

`<runDir>/ux_access_probe_<featureId>.json` is archived away the moment it is read, before the decision
is taken. This is load-bearing, not tidiness: `runSingleAgent`'s readiness check
(`readExistingOutputIfReady`) short-circuits dispatch on **any** non-empty output file, so a retained
"unauthenticated" probe would be re-read on every subsequent `--resume` and halt the run forever — even
after the operator had logged in and fixed the actual problem.

It sits at the run-dir **root**, never under `context/`, for two independent reasons: `context/` is the
evidence scope (`buildRefineEvidenceManifest` hashes every file in it, so a probe landing there would
register as changed evidence and a genuinely no-op `--refine` would stop reporting `REFINE_NOOP`), and
`context/` is where the `/figma/i` capture-arrival family is matched (so a probe there could be mistaken
for an arrived capture). `refineUxGate`'s pre-recapture archive already uses the root for exactly these
two reasons.

### 4. An unauthenticated page is never evidence

The prior rule "`playwright-cli open` is forbidden for Figma URLs" is **narrowed, not kept**: opening a
browser is now the whole point of tier 2. What survives is the rule that actually mattered — an anonymous
or login-walled page is not UX evidence, must never be captured as frames, and must never be reported as
authenticated. The verified login-wall markers (deep `/design/…` links bounce to `/email_only`, not
`/login`) are transport-independent and remain the source of truth.

### 5. The tier-2 profile lives outside the repo and is shared across features

`${QA_SKILLS_HOME:-$HOME/.qa-skills}/ux-browser-profile`, session `-s=qa-ux`. Persistent, because a manual
login must survive the `--resume` re-run that follows the halt. Outside the repo, because it holds Figma
auth cookies (CLAUDE.md secrets rule). Shared rather than per-run, because one login should serve every
feature, not only the one whose run directory happened to host it.

## Considered and rejected

- **Keep a script-side probe.** Impossible without a debug port; that is precisely what this ADR removes.
- **Fold UX access into the phase-1 figma agent and gate on the emitted sentinel afterwards.** One browser
  session instead of two, and tempting. Rejected: it rewrites the ADR-0016 gate contract and moves the
  halt after the expensive capture agent, for a saving that only materializes on the happy path.
- **`agent-browser` as a tier.** It drives Chrome over a debug port by design — the same transport this
  ADR removes.
- **Ask the operator interactively (in-session) which tier to use.** The skill runs headless and under
  cron; it would need the non-interactive halt path anyway, so the halt *is* the prompt.

## Consequences

- **Worst-case latency regresses on machines with no chrome extension.** The prior design chose the debug
  port *because* MCP chrome tools block for ~300 s when the extension/daemon is absent, and SKILL.md said
  so explicitly. Tier 1 re-introduces that exposure; a subagent cannot impose a hard timeout on an MCP
  call. `FQPO_UX_TIER=browser` is the mitigation, and this cost is accepted deliberately rather than
  discovered later.
- **Phase 0.5 now costs a spawn round-trip** on the first run of a feature with `--figma-url`, where it
  used to be a sub-second local probe. The `--resume` handshake it uses is the same one phases 1–7 and the
  refine recapture already rely on.
- **The operator gains a path that works on a stock browser.** No relaunch flag, no debug port, no
  "quit Chrome first" — the two failure modes the old prerequisite generated most often.
- **`FQPO_CDP_URL` is gone**, including as a test fixture. Suites that used a closed port to force an
  unreachable probe now seed an unauthenticated probe JSON instead — faster, and no network at all.

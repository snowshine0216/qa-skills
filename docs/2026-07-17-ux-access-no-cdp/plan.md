# Plan: UX page access via agent-driven Chrome MCP or manual-login browser (no CDP)

## Context

Today, opening the Figma/UX page is a **CDP-only** path, hard-wired into a deterministic script edge:

- `scripts/lib/figmaCapture.mjs:17` — `CDP_URL = process.env.FQPO_CDP_URL || 'http://127.0.0.1:9222'`
- `scripts/lib/figmaCapture.mjs:23` — `fetch(${CDP_URL}/json/version)` pre-check
- `scripts/lib/figmaCapture.mjs:35-37` — `playwright-cli attach --cdp=… && goto && eval <probe>`

That edge is consumed by both UX gates:

- `scripts/lib/runPhase0_5.mjs:30` — `captureFigmaProbe(figmaUrl, runDir)` → `decidePreflight` → halt exit 3
- `scripts/lib/refineUxGate.mjs:80` — same probe as the no-arrival fallback (ADR-0016)

The CDP requirement is also asserted as doctrine across docs and tests:

- `references/ux-evidence-preflight.md:29-44` — "Tier 2 — CDP attach", `:183-196` — "Start Chrome with `--remote-debugging-port=9222`", `:277-281` — "Why this matters: only `attach --cdp` … is the only viable path"
- `SKILL.md:146-148` — "reused Chrome first, then `playwright-cli` CDP attach. Do **not** use MCP Chrome extension tools for this — they block for 300 s when the daemon is absent."
- `scripts/lib/promptBuilders.mjs:315,356` — phase-1 figma agent told "CDP attach only; the anonymous `playwright-cli open` fallback is forbidden"
- `docs/qa-plan-orchestrator-workflow.html:187,435` — diagram labels "Tier-2 CDP probe", "playwright-cli CDP attach (FQPO_CDP_URL :9222)"

**Trigger:** operator directive — never attempt CDP to open the UX page. Instead prompt the operator to
either (a) reuse their existing logged-in Chrome via the chrome MCP, or (b) let the run open a fresh
browser for a manual login.

**Approved shape** (both confirmed 2026-07-17): swap the *transport*, keep the *gate*. Phase 0.5 keeps
`HALT_UX_PREFLIGHT` / exit 3 / `--allow-provisional-ux`; the pure decision core (`uxPreflight.mjs`
`decidePreflight` / `evaluateAuthMarkers` / `stampProvisional`), the shared halt renderer, and the
refine arrival-recognizer are untouched. Only the thing that opens the page changes.

**Key constraint:** Phase 0.5 is a deterministic node step (`runPhase.mjs:290-292`) and *cannot* call
the chrome MCP — that is an agent-side tool. So the probe becomes an **agent dispatch**, exactly like
the refine re-capture already does (`refineUxGate.mjs:47-54` `defaultDispatchRecapture`).
`runPhase.mjs:342` already relays `OrchestratorSpawnSignal` as `SPAWN_MANIFEST` + exit 0, so phase 0.5
gets the spawn/`--resume` round-trip for free.

**Verified feasibility:** `playwright-cli open --help` (run 2026-07-17) exposes `--headed`,
`--persistent`, and `--profile=<dir>` — so tier 2 can open a real window the operator can type into,
and a persistent profile makes the manual login survive the `--resume` re-run. The current reference
doc's claim that `open` is headless-only (`ux-evidence-preflight.md:226`) is wrong.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Where the browser is driven | Agent dispatch from phase 0.5 (`runSingleAgent`, spawn → `--resume`) | Keep a script-side edge (impossible without CDP); or fold into Phase 1 (rejected in the ask-once round) | **Medium.** The `probeFn` dep-injection seam in `refineUxGate.mjs:61` is preserved, so the transport swaps behind one function. Reverting = restore one module. |
| Probe result transport | Agent writes `context/ux_access_probe_<featureId>.json`; phase 0.5 reads + **archives it (single-use)**, then decides | Agent returns prose the script parses; or a long-lived probe file | **Low.** Single-use is load-bearing: `readExistingOutputIfReady` (`spawnAgents.mjs:30`) short-circuits on any non-empty file, so a retained stale "unauthenticated" probe would halt forever across `--resume`. Same hazard `defaultDispatchRecapture` already dodges by archiving. |
| Tier-2 browser profile location | `${QA_SKILLS_HOME:-$HOME/.qa-skills}/ux-browser-profile` (outside the repo), session `-s=qa-ux` | Per-run dir under `runDir/` | **Low-medium.** Shared+outside-repo is deliberate: it holds Figma **auth cookies** (never in the repo per CLAUDE.md secrets rule) and one login must serve every feature, not just the one whose runDir it landed in. |
| Tier-1 selection | Try chrome MCP first; `FQPO_UX_TIER=browser` forces tier 2 | Always tier 2 (no MCP) | **Low.** Escape hatch exists precisely because of the known 300 s block below. |
| `playwright-cli open` for Figma | **Un-forbidden**, but only headed + operator-authenticated | Keep the blanket ban | **Medium.** Inverts documented doctrine and `promptBuilders.test.mjs:137`. The ban's *rationale* (anonymous → CloudFront 403) is preserved as a narrower rule: never treat an unauthenticated page as evidence. |
| ADR | New ADR 0026, amends ADR-0016's "live CDP probe is the fallback" paragraph | Edit ADR-0016 in place | **Low.** ADRs are append-only here (0001-0025). |

## Assumptions & open questions

**Assumptions**
1. "Prompt user" = the *run* prints remediation and halts (exit 3) — the confirmed non-interactive
   default. It does **not** mean an in-session `AskUserQuestion`.
2. "Never ever try CDP" covers the orchestrator's own code paths. It does **not** ban the chrome MCP
   extension, which itself speaks CDP internally — the operator's directive is about *this skill*
   launching/attaching a debug-port Chrome. `agent-browser` (CDP-based, `skills/agent-browser`) is
   therefore also out as a tier.
3. `FQPO_CDP_URL` is removed, not merely defaulted off. Tests using it as a "closed port" fixture
   (`refine.runSmoke.test.mjs:326`, `runPhase0_5.smoke.test.mjs:50`) get an injected-failure fixture instead.
4. The DEFERRED_EVIDENCE sentinel contract, arrival recognizer, exit-code map (3 UX / 4 parse / 5 routing),
   and the PROVISIONAL banner are unchanged.

**Known cost, accepted by the directive**
- `SKILL.md:147-148` currently rejects the chrome MCP *because* its tools block ~300 s when the
  extension/daemon is absent. Tier 1 re-introduces exactly that exposure on machines with no extension.
  Mitigation: `FQPO_UX_TIER=browser` skips tier 1; the probe agent is instructed to attempt
  `list_connected_browsers` **once** and fall through on any error. I cannot impose a hard timeout on an
  MCP call from inside a subagent — this is an honest regression in worst-case latency, traded for the
  directive. Flagging rather than silently absorbing it.

**Open question (non-blocking; will default if unanswered)**
- Should tier 1 be tried at all on a machine with no extension, or should `FQPO_UX_TIER` default to
  `browser` and make MCP opt-in? **Defaulting to try-MCP-first**, matching the "use the existing chrome"
  half of the directive.

## Steps

Ordered; each step is TDD (test first, per CLAUDE.md), run from `skills/qa-plan-orchestrator/`.

1. **ADR 0026** — `docs/adr/0026-ux-access-agent-driven-chrome-mcp-or-manual-login-no-cdp.md`.
   Records: no CDP; two tiers; why the probe became an agent dispatch; the single-use probe file; the
   300 s tier-1 cost; what ADR-0016 paragraph it amends.

2. **`scripts/lib/uxAccessProbe.mjs`** (new; replaces `figmaCapture.mjs`, which is **deleted**).
   Exports `probeUxAccess(figmaUrl, runDir, featureId)` → `{ probe, failure }` — same shape the callers
   already consume, so `decidePreflight` and the halt renderer need no change.
   - Reads `context/ux_access_probe_<featureId>.json` if present → archive to run-dir root → parse →
     return `{ probe, failure }`.
   - Absent → `runSingleAgent('ux-access-probe-<featureId>', buildUxAccessProbePrompt(...), <path>,
     { phaseId })` → throws `OrchestratorSpawnSignal` under orchestrator (relayed at `runPhase.mjs:342`).
   - Malformed JSON → `{ probe: null, failure: 'probe-invalid: …' }` + `console.warn` (preserves the P0
     "print the TRUE cause" fix in `figmaCapture.mjs:8-14`).
   - Tests: `scripts/test/uxAccessProbe.test.mjs` — archive-on-read (single-use), malformed→failure,
     absent→dispatch.

3. **`scripts/lib/promptBuilders.mjs`** — add `buildUxAccessProbePrompt(figmaUrl, outputPath)`:
   tier 1 `list_connected_browsers` → `select_browser` → `navigate` → evaluate markers; on no connected
   browser or any error → tier 2 `playwright-cli -s=qa-ux open <url> --headed --persistent
   --profile=<QA_SKILLS_HOME>/ux-browser-profile` → `eval` the marker probe. Write the marker JSON
   (`pathname`, `hasEmailInput`, `bodyText`, `tier`) to `outputPath`. Never fabricate; never report
   authenticated from an unauthenticated page.
   Also rewrite the phase-1 figma branch (`:304-316`) and `figmaPreflightRef` (`:355-356`): drop
   CDP-attach-only; keep "an unauthenticated page is not evidence."
   - Tests: extend `scripts/lib/promptBuilders.test.mjs` — replace the `describe` at `:114`
     ("CDP attach only, no anonymous open fallback") with the two-tier contract; keep `:147`'s
     no-`--remote-debugging-port=9222` assertion (now a regression pin).

4. **`scripts/lib/runPhase0_5.mjs`** — swap `captureFigmaProbe` → `probeUxAccess(figmaUrl, runDir, featureId)`;
   let `OrchestratorSpawnSignal` propagate to the main guard. Decision/halt/provisional arms unchanged.

5. **`scripts/lib/refineUxGate.mjs`** — swap the import + the `probeFn` default (`:11`, `:63`, `:80`).
   Gate semantics, arrival-before-probe order, and `EXPECTED_CAPTURE_LINE` unchanged.

6. **`scripts/lib/uxPreflightHalt.mjs`** — reword `describeHaltReason` + `NEXT_ACTION` to the new tiers
   (the confirmed halt text: "no logged-in Chrome was reachable via the claude-in-chrome MCP, and the
   browser opened for manual login is not yet authenticated"). Update `scripts/test/uxPreflightHalt.test.mjs`.

7. **Docs** — rewrite `references/ux-evidence-preflight.md` (delete the CDP tier, the
   `--remote-debugging-port=9222` prerequisite, the Stage-1/Stage-2 flow, the decision matrix rows, and
   the "Why this matters" CDP claims; keep the *verified* login-wall marker table at `:63-78`, which is
   transport-independent). Update `SKILL.md:143-176` Pre-flight. Update the two
   `docs/qa-plan-orchestrator-workflow.html` labels.
   - Update `scripts/test/skillMd.preflight.test.mjs:24-25` — `toContain('playwright-cli')` still holds
     (tier 2 uses it), but add a pin that the Pre-flight section documents both tiers.
   - **Gate hygiene** (learned the hard way): any new doc gate names the ADR §, never the retired token —
     a prohibition sentence ("we do not attach a debug port") would otherwise trip a token-forbidding grep.

8. **Smoke tests** — `runPhase0_5.smoke.test.mjs` and `refine.runSmoke.test.mjs` drop `FQPO_CDP_URL`;
   the "unreachable" fixture becomes a pre-seeded probe JSON with unauthenticated markers (no browser,
   no network). `refine.uxGateStaleManifest.test.mjs:27` re-points its `vi.mock` to `uxAccessProbe.mjs`.

## Verification

Run from `skills/qa-plan-orchestrator/`. Every claim below is proven by an executed command, output shown.

1. **No CDP machinery remains in the skill's own code path** —
   `grep -rniE 'remote-debugging-port|9222|attach --cdp|FQPO_CDP_URL' scripts/ references/ SKILL.md`
   → expect **zero** hits (prohibition prose is written to avoid the tokens, per step 7).
2. **Full suite green** — `npm test` (vitest) → 0 failures. This covers all 7 touched test files.
3. **Phase 0.5 halts with the new reason, exit 3** — seed a run dir with `seed_figma_url` + an
   unauthenticated probe JSON; run `node scripts/lib/runPhase0_5.mjs <FID> <runDir>`; assert stdout
   contains `HALT_UX_PREFLIGHT`, the MCP/manual-login REASON, and `echo $?` = `3`.
4. **Phase 0.5 dispatches (not CDP-probes) when no probe exists** — same seed minus the probe file,
   `SPAWN_BRIDGE=orchestrator` → stdout matches `SPAWN_MANIFEST: `, exit 0, and the written manifest's
   prompt contains both tiers.
5. **Single-use probe** — run step 3 twice; assert the probe JSON is archived out of `context/` after
   the first read and the second run re-dispatches rather than re-halting on stale evidence.
6. **`--allow-provisional-ux` still escapes** — step 3 + `FQPO_ALLOW_PROVISIONAL_UX=true` → exit 0,
   `PHASE_0_5_PROVISIONAL`, `figma-pending` stamped in `task.json`.
7. **Refine gate parity** — `npx vitest run scripts/test/refineUxGate.test.mjs scripts/test/refine.runSmoke.test.mjs`
   → green, incl. the arrival-before-probe path asserting the probe is never attempted.
8. **Live tier-2 smoke (manual, reported honestly)** — `playwright-cli -s=qa-ux open <figma-url> --headed
   --persistent --profile=…` against the real BCIN design URL; confirm a headed window opens at
   `/email_only` and that the marker probe reports `authenticated:false`. I will **not** log into Figma on
   your behalf — that is the operator step this design exists to prompt for. If you'd rather I skip
   touching a real browser, say so and I'll mark this verification step not-run rather than claim it.

## Out of scope

- **Phase 1's capture mechanics** beyond the prompt rewording — the figma agent still captures frames
  itself; this changes how the *page is reached*, not what evidence is extracted.
- **The ADR-0016 refine gate contract** — arrival recognizer, conditional `figma-pending` clear,
  `shouldClearFigmaPending`, exit-code map: all unchanged.
- **The pure decision core** — `uxPreflight.mjs` is not touched. Login-wall markers stay as verified.
- **`skills/qa-browser-test` and other skills' browser paths** — this is scoped to
  `qa-plan-orchestrator`'s UX-evidence leg only. If you want the CDP ban applied repo-wide, that's a
  separate sweep (`skills/agent-browser` is CDP-based by design and would need its own decision).
- **Removing `playwright-cli`** — it stays as the tier-2 driver.
- **Any commit/push/PR** — plan gate first.

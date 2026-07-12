Verdict: PASS

Subagent: sonnet
Source: /verify (generic skill, no project-specific `verify-*` skill exists under
  `.claude/skills/qa-plan-orchestrator/` or repo root for this CLI surface — cold-started
  per the skill's fallback path using the commands the dispatch already named)
Entry point exercised:
  - `bash skills/qa-plan-orchestrator/scripts/run.sh --refine <KEY> [--allow-provisional-ux]`
    invoked LIVE four times against synthetic run dirs (one per AC-13..16 outcome), from the
    repo root, with `FQPO_RUN_DIR` pointing at a `mktemp -d` dir and `FQPO_CDP_URL` pointed at
    a closed port (`http://127.0.0.1:19222`) so the probe deterministically resolves
    `cdp-unreachable` with no live browser/network.
  - `refine.mjs` via `spawnSync(process.execPath, [REFINE_BIN, ...])` — the exact binary
    `run.sh --refine` shells out to — driven by the 5 required subprocess-smoke/unit test
    files (33 tests) plus the full `skills/qa-plan-orchestrator` vitest suite (153 files /
    1300 tests) and `bash tests/qa_plan_refine_arm_flag.sh`.

Observed behavior:

  - AC-13 (hard halt exit 3) — LIVE: ran
    `FQPO_RUN_DIR=<tmp> FQPO_CDP_URL=http://127.0.0.1:19222 SPAWN_BRIDGE=orchestrator bash
    run.sh --refine BCIN-9999` with a `figma-pending` marker, `seed_figma_url` set, no flag.
    Output:
    ```
    [figmaCapture] cdp-unreachable: fetch failed
    HALT_UX_PREFLIGHT
    PHASE: refine
    FIGMA_URL: https://www.figma.com/design/x/Y
    REASON: the design was never reached — cdp-unreachable: fetch failed. ...
    NEXT_ACTION: log into Figma in a reused/CDP Chrome (see
      skills/qa-plan-orchestrator/references/ux-evidence-preflight.md), then re-run with --resume;
      OR re-run with --allow-provisional-ux to finalize a PROVISIONAL plan.
    EXPECTED_CAPTURE: land a file under context/ whose basename matches /figma/i ...
    ```
    Exit code 3. `sha256(qa_plan_final.md)` identical before/after
    (`3ccabb15...bfbdb114d`). `task.json` still carries `{"kind":"figma-pending",...}`.
    Also confirmed by subprocess smoke `refine.runSmoke.test.mjs` describe block
    "UX gate smoke (a): hard halt (AC-13)" (passed).

  - AC-14 (provisional proceeds, marker+banner retained) — LIVE: ran the same CLI with
    `--allow-provisional-ux`, marker present, probe still unreachable
    (`[figmaCapture] cdp-unreachable: fetch failed` printed, so the probe WAS attempted and
    failed), plus a changed non-Figma `context/` file. Output ended
    `REFINE_APPLIED: BCIN-7771 — 0 scenario(s) merged/superseded, qa_plan_final.md updated`,
    exit 0. Post-run `task.json` still contains `"kind": "figma-pending"`; committed
    `qa_plan_final.md` still contains the line
    `PROVISIONAL — UX evidence pending`. Also confirmed by smoke "UX gate smoke (b):
    provisional proceed (AC-14)" (passed).

  - AC-15 (arrival clears) — LIVE: ran the CLI with a marker present, no flag, and a
    `context/figma_capture_late_<KEY>.md` file (basename matches `/figma/i`, distinct from
    the metadata file) that the manifest diff shows as new. No `[figmaCapture]` line
    appeared (probe never attempted — arrival satisfied before the probe, per the
    arrival-before-probe constraint). Output ended `REFINE_APPLIED`, exit 0, and
    `task.json` shows `"provisional": []`. Also confirmed by smoke "UX gate smoke (c):
    arrival clears (AC-15)" (passed), which additionally asserts the closed CDP port was
    never contacted.

  - AC-16 (no marker → skip, byte-identical) — LIVE: ran the CLI against a run dir whose
    `task.json` carries no `provisional` marker at all. No `[figmaCapture]` / no
    `HALT_UX_PREFLIGHT` in output; `REFINE_APPLIED` exit 0; `task.json` after the run shows
    `"provisional": []` (never touched — the gate is a true no-op, only the normal
    schema-default hydration ran). Also confirmed by smoke "UX gate smoke (d): no marker
    skips (AC-16)" (passed), which additionally asserts the probe log line is absent.

  - AC-1 (gate order) — `refine.runSmoke.test.mjs` "exits 4 and prints HALT_REFINE_PARSE ..."
    confirms parse-lint (exit 4) still wins on a broken 4-space grammar; the AC-13 live run
    above shows the gate halting (exit 3) even though the jira context file is new evidence
    (i.e. the surrounding evidence set would otherwise not be a no-op) — proving the gate
    runs before the no-op gate, not after.

  - AC-2 (skip on no marker, unit) — `refineUxGate.test.mjs` "AC-2: skips (proceed, no
    probe) when there is no figma-pending marker" — passed; `probed` flag never flips true.

  - AC-3/AC-4 (recognizer truth table) — `captureArrivalRecognizer.test.mjs` describe
    "recognizeCaptureArrival — truth table (AC-4)", 13 tests, all 6 spec rows plus edge
    cases, all passed.

  - AC-5 (pass re-dispatches / capture-failure halts) — `refineUxGate.test.mjs`: "AC-5:
    pass → re-dispatch propagates OrchestratorSpawnSignal", "AC-5: pass → capture that
    leaves the sentinel present → halt (capture-failed)", "AC-5: pass → capture that
    removes the sentinel → proceed(captureArrived)" — all 3 passed. Additionally
    `refine.uxGateStaleManifest.test.mjs` (in-process, mocks only `captureFigmaProbe` — a
    true I/O boundary) reproduces the review-fixed stale-manifest bug: a synchronous
    pass-path recapture under `SPAWN_BRIDGE=stub` is not swallowed as `REFINE_NOOP` and
    correctly clears the marker — passed.

  - AC-6 (halt renderer/text) — `refineUxGate.test.mjs` "AC-6: no arrival + probe
    unreachable + no flag → halt(exit-3 text)" plus `uxPreflightHalt.test.mjs` (byte-
    identical phase0_5 output + refine's `PHASE: refine` / `EXPECTED_CAPTURE` line) —
    passed; matches the LIVE AC-13 output verbatim.

  - AC-7 (provisional flag, unit) — `refineUxGate.test.mjs` "AC-7: no arrival + provisional
    flag → proceed, marker retained" — passed.

  - AC-8 (`shouldClearFigmaPending` truth table) — `captureArrivalRecognizer.test.mjs`
    describe "shouldClearFigmaPending — truth table (AC-8)", all 4 rows (TT/TF/FT/FF)
    asserted, all passed.

  - AC-9 (marker survives non-arrival commit) — same evidence as AC-14 (both live and
    smoke): marker retained after a successful provisional-flag refine.

  - AC-10 (CLI flag wiring) — `bash tests/qa_plan_refine_arm_flag.sh` →
    `PASS: refine --allow-provisional-ux arm wiring (3 cases)` (flag-after-key,
    flag-before-key, no-flag — each checked for correct `FQPO_ALLOW_PROVISIONAL_UX` export
    and correct issue-key resolution, driving the real `run.sh` with a stubbed `node`).

  - AC-11 (single-source sentinel) — `promptBuilders.figmaSentinel.test.mjs` (part of the
    full-suite run): the provisional writer prompt emits `DEFERRED_EVIDENCE_SENTINEL`
    verbatim, the raw literal `'DEFERRED EVIDENCE'` appears exactly once in
    `uxEvidenceSentinel.mjs`, and a repo-wide sweep of `scripts/lib/*.mjs` finds zero bare
    `DEFERRED EVIDENCE` occurrences outside that one file — all passed.

  - AC-12 (shared halt renderer) — `uxPreflightHalt.test.mjs`: `phase0_5` output is
    byte-identical to the pre-extraction `haltBlock` text; `refine` adds `PHASE: refine`
    + the `EXPECTED_CAPTURE` line — both passed, and `runPhase0_5.smoke.test.mjs` (3 tests,
    run separately) confirms phase 0.5's own halt behavior is unaffected.

  - AC-17 (full suite green) — `npx vitest run skills/qa-plan-orchestrator/scripts/test/`
    from repo root: **153 test files / 1300 tests, all passed**, 9.05s. Includes
    `runPhase0_5.smoke.test.mjs` (3/3), `noSilentFigmaDegrade.test.mjs` (1/1), and every
    `refine.*.test.mjs` file. Exit-code distinction (3 vs 4) directly observed live (AC-13
    halt = 3) and via `refine.runSmoke.test.mjs`'s HALT_REFINE_PARSE case (= 4).

Command transcript summary (repo root, nvm-sourced):
  - `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine.runSmoke.test.mjs
    skills/qa-plan-orchestrator/scripts/test/refineUxGate.test.mjs
    skills/qa-plan-orchestrator/scripts/test/captureArrivalRecognizer.test.mjs
    skills/qa-plan-orchestrator/scripts/test/uxPreflightHalt.test.mjs
    skills/qa-plan-orchestrator/scripts/test/refine.uxGateStaleManifest.test.mjs`
    → 5 files / 33 tests passed.
  - `bash tests/qa_plan_refine_arm_flag.sh` → PASS (3 cases).
  - `npx vitest run skills/qa-plan-orchestrator/scripts/test/` → 153 files / 1300 tests
    passed (full regression, AC-17).
  - 4x live `bash skills/qa-plan-orchestrator/scripts/run.sh --refine <synthetic KEY> [...]`
    against synthetic `mktemp -d` run dirs with `FQPO_CDP_URL` pointed at a closed port —
    one per AC-13/14/15/16 outcome, all matched the acceptance criteria exactly (exit
    codes, output markers, marker retention/clearing, byte-identical plan on halt).

Failures: none.

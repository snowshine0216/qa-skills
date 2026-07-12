Verdict: PASS

Subagent: sonnet
Fallback used: direct entry-point exercise (no `verifier-*`/`run-*` skill exists for qa-plan-orchestrator under `.claude/skills/`; probed repo root and skill dir per the `verify` skill's cold-start protocol, then drove the real entry points named in the dispatch)

Entry points exercised:
1. `bash skills/qa-plan-orchestrator/scripts/run.sh --help`
2. `node skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs phase0_5 <KEY> <runDir>` — HALT path (FQPO_CDP_URL pointed at a closed port) and PROVISIONAL path (FQPO_ALLOW_PROVISIONAL_UX=true), fixture recipe taken from `runPhase0_5.smoke.test.mjs`
3. `bash skills/qa-plan-orchestrator/scripts/run.sh --refine <KEY>` (broken-indent halt, no-key error, --help usage) and `node skills/qa-plan-orchestrator/scripts/lib/refine.mjs <KEY> <runDir>` (no-op path), fixture recipes taken from `tests/qpo_refine.sh` and `refine.runNoop.test.mjs`
4. `node skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs --golden-oracle BCIN-8337 --run-dir <runDir>` with `LLM_GRADER_BRIDGE=stub`, against a temp run dir holding a copy of `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md` as `drafts/qa_plan_phase6_r1.md`, per `goldenOracle.wiring.test.mjs`
5. `node` ESM one-liner importing `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs`, parsing a real 10-line slice (lines 76-85) of `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md`

Observed behavior:
  - `--help` documents `--allow-provisional-ux`, `--feature-type`, `--refine` — observed all three flags with full descriptions in the printed usage text:
    ```
    --allow-provisional-ux Finalize a PROVISIONAL plan when Figma access fails at phase 0.5 (escape hatch).
    --feature-type <type>  Explicit T0 feature-type declaration for Phase 2.5, ...
    Usage: bash skills/qa-plan-orchestrator/scripts/run.sh --refine <ISSUE_KEY>
    ```
  - Phase 0.5 HALT path (no browser reachable) — observed exit code 3, `HALT_UX_PREFLIGHT`, and a TRUE-cause diagnosis (not a fabricated login-wall claim):
    ```
    [figmaCapture] cdp-unreachable: fetch failed
    HALT_UX_PREFLIGHT
    REASON: the design was never reached — cdp-unreachable: fetch failed. Neither a connected
      authenticated Chrome (claude-in-chrome MCP) nor a CDP-attached login (playwright-cli)
      could be verified.
    ```
    stdout did NOT contain "a login wall was detected" — the diagnosis correctly distinguishes "never reached the browser" from "reached it and hit a login wall."
  - Phase 0.5 `--allow-provisional-ux` path — observed exit code 0, `PHASE_0_5_PROVISIONAL: figma evidence pending (--allow-provisional-ux)`, and `task.json.provisional` populated:
    ```json
    "provisional": [ { "kind": "figma-pending", "created_at": "2026-07-11T20:46:08.860Z" } ]
    ```
  - `--refine` with no key — observed exit code 1, `Error: --refine requires an ISSUE_KEY`, followed by full usage text (including the `--refine <ISSUE_KEY>` section).
  - `--refine` broken-indent baseline — observed exit code 4, printed (not swallowed) diagnostic:
    ```
    HALT_REFINE_PARSE: 1 unparseable region(s) in .../qa_plan_final.md
      line 3: expected a multiple of 4 spaces, got 2 spaces
    Hand-edits are never auto-reformatted — fix the indentation by hand, then re-run --refine.
    ```
  - `refine.mjs` no-op path (unchanged evidence-hash manifest) — observed exit code 0 and:
    ```
    REFINE_NOOP: evidence hash set unchanged since the last refine/finalization for BCIN-9101; baseline untouched
    ```
  - Golden-oracle stub scoring against the real BCIN-8337 plan — observed exit code 0 and `eval/golden_oracle_BCIN-8337.json`:
    ```json
    { "size": { "scenarioCount": 76, "bytes": 60667 }, "rubric_version": "v2", "recall": null, "calibration": null, "duplicateRate": null, "judge_model_id": null }
    ```
    scenario count (76) matches the plan's real scenario count; recall/calibration/duplicateRate correctly null under the stub bridge; rubric_version pinned to v2.
  - `parseQaPlan` leading-tag fix — observed on the real 10-line slice (a `<P1>` scenario followed by a `<P2>` scenario, both with a LEADING `<P#>` tag as production drafts use):
    ```json
    [
      { "title": "[happy-path] Complete the define-and-apply column-axis metric sort journey end to end", "priority": "P1" },
      { "title": "[interruption] Change the chosen metric mid-definition and resume the column-axis metric sort", "priority": "P2" }
    ]
    ```
    priorities differentiated (P1, P2 — not both defaulted to P2) and titles are free of the `<P#>` tag (only the unrelated bracketed annotation tags `[happy-path]`/`[interruption]` remain, which are not priority tags).

Failures: none

# Plan: BCIN-8194 fresh post-fix Arm A rerun

## Context

- The canonical operator brief is `docs/prompts/bcin-8194-annotation-fixes/dashboard-eyeball.md`.
- The repair batch from PR #590 is present on `main` at merge commit `10e57ecf`.
- The blocked run `20260731T052706Z-a69402a8` is immutable audit evidence and must not be resumed or modified.
- The goal is a fresh exhaustive Arm A on current code, watched phase by phase, with every verification result, finding, and obstacle recorded.

## Execution outcome — 2026-08-01

- Steps 1–5 and the live checks through Phase 6 completed; checks 3.7 and 3.9 pass.
- The operator-approved Figma deviation reused the supplied 12 frames and skipped further live Phase 0.5 authentication.
- Phase 7 was opened and honestly blocked by execution-contract promotion: two masterless manual API/engine campaigns, eight unbound P0/P1 campaign groups, and 20 unsigned manual gates.
- `qa_plan_final.md`, the execution-contract sidecar, and the wiki result were therefore not written. EYE 1.6 is partial/blocked and Arm B must not start.
- The full resumable ledger is `docs/handoffs/2026-08-01-bcin-8194-arm-a-rerun.md`; remaining repair/replacement-run work is in `docs/prompts/bcin-8194-annotation-fixes/continue-after-20260801-arm-a-phase7-block.md`.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Checkout | Work on `codex/bcin-8194-arm-a-rerun` in `/Users/xuyin/Documents/Repository/qa-skills` | Run directly on `main` | Low; branch can be discarded after the documentation is merged. |
| Run identity | Mint a fresh Arm A | Resume the blocked July 31 run | Prohibited; it would corrupt immutable audit evidence. |
| Backtest mode | Keep `--as-of 2026-07-19` | Run without a cutoff | High; an unbounded run cannot be reused as a clean calibration baseline. |
| Dashboard | Restart and own port 4317 for this session | Preserve the previous long-running instance | Low; the operator explicitly approved restarting it on 2026-08-01. |
| Visual adjudication | Codex rules when rendered evidence is reliable; notify the operator when it is not | Require the operator to rule on every phase | Low, but unresolved visual checks must remain explicitly unverified. |
| Mid-run defects | Record findings and finish or stop honestly; do not patch code mid-run | Fix defects as they appear | High; a code change would invalidate every earlier phase verdict. |
| Documentation | Add a new ledger/handoff, update the July 30 handoff's remaining section, and write a continuation prompt | Rewrite July 31 evidence | High; rewriting would erase the historical audit trail. |

## Assumptions & open questions

- The existing request prose, Figma URL, local 12-frame directory, dry-run flag, exhaustive flag, and cutoff remain authoritative.
- Port 4317 is available to restart. If another process appears later, record the ownership conflict before acting.
- No open question blocks the start. Any unreliable visual rendering becomes an explicit operator-confirmation item rather than an inferred pass.

## Out of scope

- Arm B and the exhaustive-versus-legacy comparison.
- Fixing new code defects during the live Arm A run.
- Editing or resuming `20260731T052706Z-a69402a8`.
- Sending Phase 7 notifications (`--dry-run` remains required).

## Steps

1. Create the verification branch and persist this plan plus a live handoff/progress ledger.
2. Verify the cutoff, request file, Figma frames, dependencies, credentials, dashboard, and unfinished-run state.
3. Start a fresh exhaustive Arm A and record its exact run ID immediately.
4. Drive phases 0, 0.5, 1, 2, 2.5, 3, 4a, 4c, 4b, 4.5, 5a, 5b, 6, and 7 through the native manifest/resume protocol.
5. Stop after each phase and compare declared I/O, rendered dashboard rows, on-disk artifacts, raw prompts, and evidence-use explanations.
6. Run cutoff verification, change-set recall check 3.7, raw-patch readability check 3.9, dashboard appearance check 1.6, and final Arm A integrity checks.
7. Record every pass, finding, obstacle, retry, command, and evidence path in the new ledger; update the older handoff and write a self-contained remaining-work prompt.
8. Verify and stage all tracked documentation deliverables without committing or pushing unless separately requested.

## Verification

### Automated checks

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Cutoff still excludes the approved Jira keys | `node skills/qa-plan-orchestrator/scripts/backtestCutoffProbe.mjs BCIN-8194 --as-of 2026-07-19 --expect-excluded BCIN-9138,BCIN-9165,DOC-832` | Exit 0 and exact excluded set. |
| A2 | Arm A finalization | `test -f output/qa-plan-orchestrator/BCIN-8194/runs/$ARM_A_RUN_ID/qa_plan_final.md` | **BLOCKED / expected nonzero for this audit:** Phase 7 promotion refused the execution contract, so no final plan was written. |
| A3 | Backtest held | Inspect `context/backtest_cutoff_BCIN-8194.md` and its JSON twin | Status is `ok`; excluded keys match A1. |
| A4 | Recall check 3.7 | Run `compareChangeSetRecall` in backtest mode against the executable 18-ID fixture and its exclusions | No missing IDs and no leaked excluded changes. |
| A5 | Documentation is internally consistent | Resolve every recorded path and rerun the final status commands listed in the handoff | No missing claimed evidence and no checked item without same-session proof. |

### Eyeball checks

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Four dashboard checks for every completed phase | `http://localhost:4317/#qa-plan-orchestrator/BCIN-8194/<ARM_A_RUN_ID>` | Inputs, raw prompts, declared outputs, and evidence use are legible and truthful; every finding states expected vs observed. | New Arm A ledger/handoff. |
| E2 | Raw patch readability (3.9) | Open a `.patch` through the phase-1 GitHub raw-diff artifact | Patch renders as readable text and does not download or 404. | New Arm A ledger/handoff. |
| E3 | Overall dashboard appearance (1.6) | Inspect all fourteen phase bands at the run URL | Phase state, attempts, failures, diagnostics, and artifacts are understandable without terminal-only context. | New Arm A ledger/handoff. |
| E4 | Final plan lineage | Inspect phase 7 and open the final plan, execution sidecar when applicable, finalization record, summary, and wiki result | Final outputs are browsable and connected back to the frozen spine and prior phase artifacts. | New Arm A ledger/handoff. |

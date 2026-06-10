# Handoff — Verify Plan A detection core against REAL data before building Plans B/C/D

**For:** a fresh session. **Goal of that session:** verification only — do **not** start B/C/D until this passes.
**Written:** 2026-06-10 (autodev plan-mode run close-out).

---

## Why this session exists (the one-paragraph version)

Plan A (qa-browser-test Phase 1 defect-detection core) is implemented, reviewed twice, and merged to `main` as **v0.15.14.0**. It is **pure logic, unit-tested (30 tests), but has never seen real data.** Every module consumes a normalized `ErrorSignal` shape that is *an assumption* about what `playwright-cli console`/`network` output looks like — the live adapter that produces it is Plan C, not yet written. Before committing to B/C/D, confirm that assumption against reality: capture real `playwright-cli` console+network JSON from a live MicroStrategy run and validate that Plan A's shape + detection behaviors (cross-channel `signalKey` collapse, dedup, redaction, intermittency) hold up. This de-risks Plan C's adapter and gives Plan D its first real T1 golden trace.

## Current state — already done, do NOT redo

| Thing | Where |
|---|---|
| 5 detection modules | `skills/qa-browser-test/scripts/lib/{errorSignal,productDefect,defectFingerprint,errorChannel,productDefectStore}.mjs` |
| 30 unit tests | `skills/qa-browser-test/scripts/test/*.test.mjs` (run: `npx vitest run skills/qa-browser-test/scripts/test/errorSignal.test.mjs skills/qa-browser-test/scripts/test/productDefect.test.mjs skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs skills/qa-browser-test/scripts/test/errorChannel.test.mjs skills/qa-browser-test/scripts/test/productDefectStore.test.mjs`) |
| Run record (verdicts, progress) | `docs/2026-06-10-qa-browser-defect-detection/` — see `PROGRESS.md`, `items/001-*.md` |
| Plan A (source of truth) | `docs/2026-06-10-qa-browser-defect-detection/items/001-plan.md` (= `docs/superpowers/plans/2026-06-10-qa-browser-test-phase1-defect-detection.md`) |
| R4 design spec (whole effort) | `docs/superpowers/specs/2026-06-10-qa-browser-test-parallel-exploratory-design.md` §6.4 (C3), §6.6 (product-defect pipeline) |
| Release / PRs | v0.15.14.0; item PR #258 (merged→feature branch); final PR #259 (feature→main, merged with explicit opt-in) |
| Deferred design nits | `TODOS.md` → "qa-browser-test Phase 1 defect-detection — deferred review nits (v0.15.14.0)" |

Three latent issues were already fixed over the verbatim plan during review (see `items/001-review.md`): Basic-auth credential redaction, allowlist invalid-regex crash guard, immutable intermittency. Don't re-litigate those.

## The verification to perform (in order)

1. **Capture real `playwright-cli` console + network JSON** from a live `qa-browser-test`/`strategy-test` run against a MicroStrategy build (Library / BI Web). This is literally Plan C's stated first task, pulled forward as a de-risking step. Save the raw JSON as a fixture.
2. **Validate the `ErrorSignal` mapping + `signalKey`** on that real data:
   - Do the assumed fields exist (`channel`/`level`/`url`/`status`/`message`/`ts`)? What does the real JSON actually call them?
   - Do a console report and a network report of the *same* failed request collapse to one `signalKey`?
   - Are the URLs absolute (→ the relative-URL fallback nit is moot) or relative?
   - Does Playwright report connection-refused / aborted requests as `status: 0`? (→ confirms/denies the deferred `status:0→null` nit.)
   - Is the evidence payload a flat string or a structured object? (→ confirms/denies the structured-evidence redaction nit.)
3. **Check the 5 deferred nits against reality** (TODOS list above). Promote any that actually bite on real data into Plan C's scope; close the rest as non-issues with evidence.
4. **Hand-run a mini T1 trace-replay**: feed the captured real signals through the Plan A pipeline (`dedupeSignals` → `classifyIntermittency` → `computeFingerprint` → `redactEvidence` → `appendDefect`/`readDefects`) and eyeball the product defects produced. This previews Plan D's eval harness and is the cheapest possible end-to-end validation.
5. **⏰ TIME-SENSITIVE (from project memory):** capture T1 *defective-build* traces for the BCED-4819-class High defects **before** the fix PRs **#9610 / #9621** merge — the positive signals vanish once those fixes land. Target defects: 5979 / 5982 / 5983 / 5986 / 5987 / 5989 (context: `output/defects-analysis/BCED-4819/BCED-4819_REPORT_FINAL.md`). These captured traces become Plan D's T1 golden set and the highest-value verification input.

## Exit criteria for the verification session

- A captured real-trace fixture (console+network JSON) committed to the repo (candidate Plan-D T1 golden).
- A written verdict: **does the `ErrorSignal` shape hold as-is, or must Plan C's adapter reshape it?** Which of the 5 deferred nits are real?
- A go / no-go for B/C/D, plus any spec amendments to `…parallel-exploratory-design.md` the captured data demands.

## Suggested skills (invoke in the new session)

- **`strategy-test`** — drives `playwright-cli` against MicroStrategy Library / Webstation / BI Web; this is the surface that emits the real console/network output to capture.
- **`playwright-cli`** — capture console/network JSON. Gotchas (verified): **no per-session `kill`** (use `-s=<lane> close` + `list` to verify); **no console/network `--clear`** (use a `ts` watermark to scope a capture window).
- **`qa-browser-test`** — the consumer pipeline these modules feed; useful for grounding the real run.
- **`eks-env`** — only if a fresh MicroStrategy lab env is needed.
- **`autodev`** — once verification returns go + any amendments, use it again to implement Plan B, then C, then D.

## Environment / credentials

Lab hosts (k3s + MicroStrategy) and SSH/API credentials live in the **auto-memory** (`reference_tec_l_1183620`, `reference_tec_l_1169881`, `reference_web_nodes`) — deliberately **not** embedded here. The fresh session loads the same memory. Auto-Dash/chat stack notes: `reference_autodash2_chat_stack`.

## Don'ts (from memory, verified in code)

- Don't enable regression-overlay; dedup defects only at triage (no teaching-to-the-test).
- Don't re-key `captured_at`→`finding_id` casually — Plan B touches `findingSchema`/`consolidator`/`findingsSync`/`sessionRunner.finalizeRun` in lockstep (keep `captured_at` as the consolidator sort key).
- Don't redesign Plan A's deliberate scoping (the deferred nits are Plan C's job); the verification's job is to *confirm or deny* those scoping bets with real data, not to patch Plan A speculatively.

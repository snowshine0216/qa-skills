# Handoff — Verify Plan A detection core against REAL data before building Plans B/C/D

**For:** a fresh session. **Goal of that session:** verification only — do **not** start B/C/D until this passes.
**Written:** 2026-06-10 (autodev plan-mode run close-out).

---

## ✅ STATUS: VERIFICATION DONE — 2026-06-10 — verdict **GO for B/C/D**

The shape-verification below (steps 1–4) is **complete**. Full evidence-backed verdict + reproducible
fixtures: [`verification/VERIFICATION-VERDICT.md`](verification/VERIFICATION-VERDICT.md) (committed on branch
`verification/qa-browser-defect-detection-realdata`, not pushed). Headlines:

- **`ErrorSignal` shape holds as a target, but exists nowhere as JSON** — `playwright-cli console`/`network`
  emit plain **text**, there is **no network log file**, and `ts` is **absent** from events. Plan C's adapter
  must *construct* the shape; recommend the structured `run-code`/`page.on(...)` path over text-parsing.
- **Nit dispositions:** #1 **re-scoped** (connection-refused = `status: null`, **not `0`**; CLI `:0` is the
  source *lineNumber*), #2 latent-confirmed (URLs absolute), #3/#4/#5 confirmed real → all in `TODOS.md`.
- **2 new amendments Plan C must absorb:** **A (P1)** cross-channel collapse needs status reconciliation
  (naive adapter collapses 1 key, corrected 3); **B (P1/P2 security)** `redactEvidence` leaks MSTR
  `?authToken=` URL query param.

**The only remaining item is the MSTR defect-golden T1 capture (former step 5) — see the next section.**
Everything below the "Original handoff" divider is now historical record.

---

## ⏳ REMAINING WORK — MSTR defect-golden T1 capture (the time-sensitive piece)

**What it is:** capture real *defective-build* `playwright-cli` console+network traces for the BCED-4819-class
High defects (5979 / 5982 / 5983 / 5986 / 5987 / 5989) → Plan D's T1 **defect**-golden set. (The committed
`structured-capture.json` is only the *shape*-golden; this is the missing *defect*-golden.)

**When — before or after B/C/D?  → Neither; it is gated on an EXTERNAL clock, not on plan progress.**
Run the **raw capture** as an urgent out-of-band task **as soon as the prerequisites are in hand — ideally
concurrent with Plan B, before Plan C's adapter is finalized.** Then build the golden assertions during/after
Plans C/D. Rationale:

1. **The fix-PR merge is the only hard deadline.** The defective-build positive signals **vanish** once
   **#9610 / #9621** merge. That clock is independent of B/C/D, so "after B/C/D" risks the window closing →
   T1 golden set **lost permanently** (degrades to the harder T2 "pin & redeploy a defective build" path).
2. **It de-risks Plan C, not just Plan D.** A real MSTR trace exposes MicroStrategy's actual error
   *vocabulary* (REST URL shapes, MSTR console-error formats, whether failed REST calls surface as parseable
   4xx/5xx) — directly informing Plan C's adapter parsing, esp. **Amendment A** status reconciliation. The
   verification probe proved the *playwright* shape but not *MSTR's* error content.
3. **Capture ≠ consume.** The capture harness ([`verification/capture-structured.js`](verification/capture-structured.js))
   is proven and format-stable — you do **not** need Plan C's adapter to *capture* raw JSON, only to
   *transform* it. So: **capture raw now; replay through the finalized adapter in C/D.**

**Gate it first (this part can be done immediately, independent of B/C/D):**
- (a) **Is the window still open?** Are #9610/#9621 still unmerged and is the defective build still deployed?
  (Per memory `[[reference_tec_l_1183620]]`, the helm release is upgraded ~daily — verify the build version
  is still pre-fix.) If the window is closed, urgency evaporates; it becomes a no-rush deliberate-pinned-build
  (T2) task.
- (b) **Does each target defect actually emit a console/network signal?** Quick repro via the harness. Any
  that don't are the **Phase-2 content-key oracle's** job, **not** Plan A's T1 set — drop them from this
  capture.

**Prerequisites this session could NOT satisfy (why it wasn't done here — blocked on inputs, NOT connectivity):**
- The Library is **reachable** (FQDN/SNI → `303` login / `401` API; bare-IP 404 is istio Host/SNI routing).
- ❌ `output/defects-analysis/BCED-4819/BCED-4819_REPORT_FINAL.md` is **absent from this workspace** — no
  repro steps / target objects for the six defects.
- ❌ Defective-build deploy + #9610/#9621 merge status **unverifiable** from this session (daily helm
  upgrades; product PRs not reachable via local `gh`).
- ❌ Library **app login credentials** not confirmed available (SSH creds are known; app creds are not).

**How (once prerequisites are met):** SSH/resolve the Library FQDN → authenticate a `playwright-cli` session
→ drive each confirmed-observable defect's repro → capture via `capture-structured.js` → park the raw JSON as
Plan-D T1 fixtures. Connectivity, harness, and adapter shape are all proven here, so that session is purely an
**env + repro** exercise.

---

## --- Original handoff (historical — steps 1–4 RESOLVED, step 5 → "Remaining work" above) ---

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

> ✅ Steps 1–4 **DONE** 2026-06-10 — done against a deterministic local probe page (the playwright
> console/network normalization is origin-independent, so it fully validates the *shape*). Evidence:
> [`verification/`](verification/) + [`VERIFICATION-VERDICT.md`](verification/VERIFICATION-VERDICT.md).
> Step 5 → re-scoped to the "Remaining work" section at the top.

1. ✅ **Capture real `playwright-cli` console + network JSON** — captured both CLI-text and structured
   `page.on(...)` surfaces. Fixture: `verification/fixtures/structured-capture.json`. **Finding:** there is no
   JSON surface — `console`/`network` emit text, no network log file exists.
2. ✅ **Validate the `ErrorSignal` mapping + `signalKey`** — fields recoverable but must be *constructed* by
   the adapter; console+network of the same request collapse **only** if the adapter reconciles status
   (Amendment A); URLs **absolute**; connection-refused = `status: null` **not `0`** (CLI `:0` is lineNumber);
   playwright emits flat text, the structured `evidence` object is built downstream.
3. ✅ **Check the 5 deferred nits against reality** — #1 re-scoped, #2 latent, #3/#4/#5 real, + new
   Amendments A & B. All in `TODOS.md`.
4. ✅ **Hand-run a mini T1 trace-replay** — `verification/replay.mjs` ran the real signals through the actual
   `dedupeSignals → classifyIntermittency → computeFingerprint → redactEvidence → appendDefect/readDefects`
   pipeline (no mocks). Output: `verification/fixtures/replay-output.txt`.
5. ⏳ **MSTR defect-golden T1 capture** — **NOT done; re-scoped to the "Remaining work" section at the top**
   (blocked on missing BCED-4819 report / build confirmation / Library creds; sequencing answer there).

## Exit criteria for the verification session

- ✅ A captured real-trace fixture (console+network) committed → `verification/fixtures/structured-capture.json`
  (Plan-D T1 *shape*-golden; the *defect*-golden is the remaining MSTR capture).
- ✅ A written verdict — shape holds as a target but the adapter must construct it; #1 re-scoped, #2 latent,
  #3/#4/#5 real (+ Amendments A & B). See `VERIFICATION-VERDICT.md`.
- ✅ Go / no-go + spec amendments → **GO**; amendments for `…parallel-exploratory-design.md` §6.4/§6.6 listed
  in the verdict.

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

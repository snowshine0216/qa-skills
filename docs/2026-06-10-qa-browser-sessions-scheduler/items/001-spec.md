# Spec — qa-browser-test Phase 1, Plan C: sessions + scheduler + executor wiring + live capability adapter

> **Provenance (spec mode):** This spec is a faithful synthesis of the *already-authored, already-grilled*
> design for **Plan C**. The user's invocation was: *"Write and implement Plan C for qa-browser-test Phase 1
> (sessions + scheduler + executor wiring + live capability adapter)."* The design went through 4 adversarial
> review rounds (R4) and a real-data verification pass. Sources of truth, in priority order:
> 1. `docs/superpowers/specs/2026-06-10-qa-browser-test-parallel-exploratory-design.md` — **§6.1** (Plan C scope),
>    §4 (principles), §6.2–§6.6 (the pieces Plan C wires live), §8 (degradation), §9 (corrected paths), §13 (validation).
> 2. `docs/2026-06-10-qa-browser-parallel-safety/HANDOFF.md` — the Plan-B→Plan-C handoff: exact primitives Plan C consumes.
> 3. `docs/2026-06-10-qa-browser-defect-detection/verification/VERIFICATION-VERDICT.md` — the real-`playwright-cli`
>    findings the live adapter MUST absorb (Amendments A & B, re-scoped nit #1, nits #2–#5).
> 4. `TODOS.md` → "qa-browser-test Phase 1 defect-detection — deferred review nits" (the 5 nits + 2 amendments).
>
> Grill is **pre-completed ⏭️** — R4 + the verification verdict already grilled this design against the domain
> model. The orchestrator must not re-grill (autodev spec-mode contract).

## Goal

Wire the **already-merged Plan-A detection core** (errorSignal / errorChannel / productDefect /
defectFingerprint / productDefectStore — v0.15.14.0) and the **already-merged Plan-B parallel-safety
primitives** (commitLock / unitContainer / laneRecovery / findingId — v0.15.15.0) into the live
`qa-browser-test` execution path so the skill can (1) run up to **5 concurrent per-lane browser sessions**
on one shared dashboard `/edit` (race-free, fenced recovery) and (2) actually **detect product defects** at
runtime via a C3 error channel + simple C2 adversarial probes. This is the bridge between the merged pure
logic and live execution. The headline deliverable is the **live capability adapter**: the normalizer that
turns real `playwright-cli` `page.on(console|pageerror|requestfinished|requestfailed)` events into the
`ErrorSignal` shape the C3 logic consumes — a shape that, per the verification verdict, **exists nowhere as
JSON and must be constructed**.

## Acceptance criteria (each independently verifiable)

### A. Live capability adapter (the first and highest-value task — pure logic, real-fixture tested)
1. A new module (e.g. `scripts/lib/captureAdapter.mjs`) exports a pure `normalizeCapture(capture, opts)` that
   maps a parsed structured capture `{ consoleEvents[], networkEvents[] }` into an array of `ErrorSignal`
   (`{channel, level, url, status, message, ts}`) — the exact shape documented in
   `scripts/lib/errorSignal.mjs`. **No I/O in the normalizer.**
2. It is unit-tested against the **committed real-trace fixture**
   `docs/2026-06-10-qa-browser-defect-detection/verification/fixtures/structured-capture.json`
   (raw `playwright-cli --raw run-code` output — note it is a JSON-*string*; the adapter's parse step handles
   the double-encoding). Tests assert the normalized output field-by-field against that real data.
3. **Per-event mapping rules (from the verification verdict):**
   - `pageerror` → `{channel:'console', level:'error', url:'', status:null, message:text}`.
   - console `error`/`warning` (user echoes / JS) → `{channel:'console', level:type, url:location.url, status:null}`.
   - console **"Failed to load resource …"** resource errors → `url = location.url` (which IS the request URL,
     confirmed absolute in the fixture).
   - network `requestfinished` → `{channel:'network', url:request.url, status:<number>, level:inferred}`.
   - network `requestfailed` (connection refused) → `{channel:'network', url:request.url, status:null,
     level:'error', message:failure}`. **Map `requestfailed → status:null`, never `0`** (re-scoped nit #1).
   - **`ts` is absent** from `page.on` events → the adapter **stamps its own `ts`** from capture-order index
     (deterministic; preferred over `Date.now()` for test stability).
   - Network `level` is **inferred** (no `level` field on network events): `status>=400` or `requestfailed`
     → `error`; otherwise not emitted as an error signal (success/info network noise is filtered, not defected).
4. **AMENDMENT A (P1) — cross-channel status reconciliation.** For an HTTP error reported on *both* channels
   (network `status:404` + console `"…responded with a status of 404"`), the adapter MUST give both sides a
   consistent status so `signalKey` collapses them. Implement via **one of** the two verdict-blessed options:
   (a) parse `status of (\d{3})` out of the console "Failed to load resource" prose, **or** (b) drop the
   console resource-error duplicates and trust the network channel. **Verifiable bar:** replaying the fixture
   through `dedupeSignals` after normalization collapses the cross-channel HTTP failures the way the *corrected*
   adapter does in `verification/VERIFICATION-VERDICT.md` (**3 collapsed keys, not the naive 1**). User-authored
   console echoes (`request failed: /api/missing returned 404`) key off the page URL and remain distinct —
   correct and expected.
5. A version-aware capability probe records the `playwright-cli` version into `run.json` and, when no
   console/network channel is available, **disables C3 and reports it** (§6.4, §8 — never silent).

### B. Absorb the verified nits & Amendment B (touch the merged pure logic minimally, test each)
6. **AMENDMENT B (security, P1) — `redactEvidence` must redact the MSTR `?authToken=` URL query param.**
   Add a query-param rule (`authToken`/`auth_token`/generic `token`) to `REDACTIONS` in
   `scripts/lib/defectFingerprint.mjs`. Regression test: a realistic MSTR URL with `?authToken=secret123&pwd=…`
   has BOTH redacted (today `pwd=` is redacted but `authToken=` leaks).
7. **Nit #3 — structured-evidence redaction.** The Stage-9/persistence path must map `redactEvidence` over each
   nested evidence string, not pass the `evidence` object (which silently returns unredacted). Provide a
   `redactEvidenceObject(evidence)` helper (or equivalent) that deep-maps string fields, and test it.
8. **Nit #5 — `channels` Set serialization.** Before persisting a deduped signal, convert its `channels` `Set`
   to `Array.from(channels)` (today `JSON.stringify` drops the Set to `{}`, losing cross-channel evidence). Test
   round-trips through `JSON.stringify`.
9. **Nit #4 — corrupt-JSONL resilience.** `readDefects` (productDefectStore.mjs) must not abort the whole read
   on one malformed line; skip-with-context or rethrow with file+line number. Test with a deliberately corrupt line.
10. **Nit #2 — relative-URL fallback** is *confirmed latent* (real adapter URLs are absolute). Keep deferred;
    do NOT add speculative code. If the adapter ever pulls a URL from message prose it must resolve to origin
    first — note only, no implementation this plan.

### C. Per-lane sessions + round-robin scheduler + fenced recovery (wiring; logic tested, live deferred)
11. A per-lane session-name derivation (extend `sessionName.mjs` or a sibling): given a run dir + lane index
    `k∈1..N`, derive `qa-<run>-w<k>` (cap N=5, default 4), each a safe shell token. Unit-tested.
12. The Stage-6 scheduler dispatches scenarios **round-robin across ≤N lanes** using
    `skills/ci-batch-report/scripts/sliding-semaphore.mjs` (`runWithSlidingWindow`) to cap fan-out. It **keeps
    the prerequisite-capability gate** (`subObjectV1.mjs` `isScenarioUnblocked` prereq branch) as a dispatch
    filter, and **drops only the `chapter-asc` *ordering*** (the chapter-asc branch). Unit-tested: the selection
    function still blocks scenarios needing an unverified recipe, but no longer forces chapter order.
13. Each (re)dispatch writes only to `scenarios/<id>/attempts/<gen>/` (Plan-B `unitContainer`), pins
    `QA_BROWSER_SCREENSHOT_DIR` to that attempt's screenshots dir, and runs on its lane's own session. On
    dispatch timeout the orchestrator calls Plan-B `laneRecovery.closeAndVerifyGone` (`close` + `list` verify,
    **never `kill-all`**), increments `generation`, allocates a fresh lane session, and redispatches into a new
    `attempts/<gen>/`. The wiring is unit/structurally tested; **the live concurrency run itself is out of scope
    (see Non-goals).**
14. **Stage-5.5 lane preflight** logic: build the commands that open N per-lane sessions on the one canonical
    `/edit` and verify (a) N concurrent editors and (b) 2 concurrent scratch Save-As. The **decision/fallback
    logic is pure and tested**: N-editor failure → fall back to fewer lanes / serial (reported); Save-As failure
    → disable the Phase-2 persistence probe (reported). Live execution of the preflight is orchestrator-driven
    and exercised only in a live-golden run (Non-goals).
15. The repo-root cross-lane stray-screenshot sweep (`screenshotAuditor.mjs` ~:130) is **disabled under parallel**
    behind a flag (it self-documents misattribution under concurrency). Tested: with the parallel flag set, the
    sweep is skipped; default (serial) behavior is unchanged.

### D. C3 + simple-C2 executor-prompt wiring (prompt-content tested)
16. The Stage-6 executor prompt builder (`scenarioRunner.buildScenarioPrompt`) injects, under a Phase-1 flag:
    - the **C3 error-channel read loop** — record a `ts` watermark → perform the scenario steps → read
      console-errors + network entries with `ts > watermark` via the structured `page.on` path → emit candidates
      (no console/network `--clear` exists — watermark only).
    - the **simple C2 probes** — undo/redo-then-assert-restore (→5987), residual-sweep of source after move/delete
      (→5989/5988), config-dialog-survival (→ config half of 5982).
    - the **known-gaps split**: keep affordance suppression, remove the global "confirm and STOP".
   Verified by asserting the built prompt string contains these instruction blocks when the flag is on, and does
   not when off (back-compat).

### E. Suite & back-compat
17. The full `vitest` suite is green (no regressions to the 4854 baseline). All new pure logic has unit tests with
    real values; CLI entry points get subprocess smoke tests (`spawnSync(process.execPath, …)`). Every new behavior
    is **flag-gated** so default (serial, no-C3) behavior of existing runs is byte-identical where it must be.

## Non-goals (explicit deferrals — do NOT implement here)

- **Live-golden (T2) run, 5-lane==1-lane equivalence, true catch-rate against BCED-4819.** These require a pinned
  *pre-fix* defective MSTR build + the BCED-4819 report + Library app creds — the verification verdict (item #5)
  **confirmed these inputs are blocked / unavailable** in an autonomous session. They belong to **Plan D's eval
  harness** and a dedicated live-env session (R4 §13 T2/T3). This plan delivers the *code + logic tests + subprocess
  smoke*; it does NOT claim live defect-catch coverage.
- **C1 invariant oracle + in-place persistence probe (Phase 2).** §6.7/§6.8 — deferred to Phase 2 by design.
- **Plan D eval harness** (replace stub `benchmarks/adapter.mjs`, trace-replay corpus). Separate plan.
- **Stage-9 `--file-defects` issue filing.** Report-only is the Phase-1 default; filing is precision-gated/later.
- **Making `commitUnit` incremental.** Carry-forward; required only *before* raising the lane cap or N≫72 (§6.3) —
  N=72 today is ~1–3% wall-clock, fine.
- **`qa-plan-orchestrator` `operation_class` / `invariants.json`.** Phase 2 (C1) only.

## Constraints

- **Functional-programming house style (CLAUDE.md):** pure functions, immutability (`const`, spread — no
  mutation of args), small focused modules (<200 lines), I/O only at edges. The normalizer and all decision
  logic MUST be pure.
- **TDD (CLAUDE.md):** red→green→refactor; tests in `skills/qa-browser-test/scripts/test/*.test.mjs` mirroring
  source; never mock the module under test; subprocess smoke tests for CLI entry points.
- **Plan-B invariants must be respected:**
  - `commitLock` is **non-reentrant**; pass `{locked:true}` to any append/reconcile reachable while the lock is
    held. The lock `maxAge`/`timeout` (35 min) MUST stay ≥ the longest in-lock subprocess — if Plan C adds
    anything slower inside the lock, raise both.
  - Identity is committer-assigned `finding_id = <unit_id>:<gen>:<seq>`; back-fill is already wired into
    `syncFindings`/`finalizeRun` — do not re-key again.
- **`playwright-cli` reality (verified):** no per-session `kill` (use `-s=<lane> close` + `list`); no
  console/network `--clear` (use a `ts` watermark); the structured `run-code`/`page.on` path is the adapter's
  source of truth, NOT CLI text-parsing.
- **No regressions:** the merged Plan-A/Plan-B logic stays green; new behavior is flag-gated; default serial
  runs unchanged. Node 22+ (repo minimum) — run tests under the repo's `.nvmrc` node.
- **Security:** Amendment B (authToken query-param redaction) must land before any evidence persistence path is
  exercised; redaction is applied to every persisted evidence string.
- **`SKILL.md:324`** currently disclaims parallel Stage 6 ("STRICT CONTRACT: sequential"). Update it to stop
  contradicting the parallel contract this plan introduces (flag-gated, with the safety preflight as the gate).

## Resolved decisions (carried from R4 + verification — no re-grill needed)

- Parallelism = **per-lane sessions** (separate browsers, one shared dashboard, no canonical save), NOT copies →
  full per-scenario isolation → **round-robin, no conflict graph**.
- Adapter source of truth = structured `page.on(...)` via `run-code`, **not** CLI text-parsing (avoids the `:0`
  lineNumber-as-status trap).
- Cross-channel collapse requires status reconciliation (Amendment A) — the headline adapter dependency.
- Recovery is fenced + actor-aware: `close`+verify-gone, generation increment, fenced promote; liveness is
  orchestrator-observed (no heartbeat).
- Report-only by default; defect-report dedup happens ONLY at Stage 8/9 triage (never during candidate
  generation — else T2 is circular).

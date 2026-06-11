# 003 — Feedback + issue filing (report-only default, flag-gated)  (design §6.6/§6.9 / build-step 7)

**Source:** design §6.6 (defect pipeline) + §6.9 (deferred feedback) + §7 step 7 + §9 (github-issue-creator
scope) + §13 (precision gating). Pre-authored from reviewed R4 design.

## Goal

Turn the per-scenario product-defect candidates into a **report-only Stage-8 surface** and an
**opt-in, flag-gated Stage-9 GitHub-issue filing path** — so defects are visible by default and only
auto-filed behind `--file-defects` + a severity gate + a **precision gate that is OFF until precision
is measured** (spec non-goal: "no auto-filing by default … until precision is measured"). Build the
machinery; do not (cannot) measure precision here (blocked on Plan D + live env — see SKIPPED.md).

## Acceptance criteria

1. **Defect-report dedup at triage ONLY** (design §6.6: "Defect-report dedup runs ONLY at Stage 8/9
   triage, never during candidate generation") — a pure function dedups a defect list by `fingerprint`
   (already deterministic via `defectFingerprint`), collapsing reproductions and tallying occurrences /
   `triage_state`. Used by Stage 8 + Stage 9, never during Stage-6 capture.
2. **Stage-8 report surfaces defects (report-only)** — `finalReportBuilder` gains a **conditional
   "Product Defects (report-only)"** section instruction: "if `product_defects_triage.json` /
   `product_defects.jsonl` exists, surface the deduped defects (severity, title, observed/expected,
   evidence pointers)." No filing. **No `runStage` change** — the instruction is self-contained +
   conditional (consistent with the deferred-runStage pattern of items 001/002); absent file → the
   agent omits the section.
3. **`product_defect → issue` adapter** — a pure function maps a defect record to the
   github-issue-creator's expected suggestion/issue shape (title, severity→label, body with
   observed/expected/evidence), so defects and improvement-suggestions file through one path.
4. **`--file-defects` gate + severity gate (env-var realized)** — realize the gates as **env vars**,
   consistent with the existing `stageRunner` `DEFAULT_ENV` pattern (`QA_BROWSER_SKIP_CONFIRM` /
   `QA_BROWSER_AUTO_FILE_ISSUES` / `GH_ISSUE_SELECTION_OVERRIDE`): `QA_BROWSER_FILE_DEFECTS` (default
   OFF), `QA_BROWSER_DEFECT_SEVERITY_GATE` (default `high`). Read in the qa-browser-test
   `githubIssuesStage.mjs` wrapper — **no `runStage` parseArgs surgery** (lower-risk, matches the house
   pattern). OFF → report-only (no issues). ON → filter defects to `severity ≥ gate`, adapt, file via
   the existing `fileIssuesForSuggestions` → `gh issue create` path (honoring its `dryRun` boundary).
5. **Precision guard (default refuse-to-file)** — even with `--file-defects` ON, auto-filing is
   **refused** unless an explicit measured-precision signal is present (e.g.
   `--defects-precision-measured` / a recorded precision artifact ≥ bar). Default → return a
   `skipped: precision-gate-not-met` result and surface the reason. This encodes the spec non-goal and
   is the safe default for this environment (no holdout measurement available). A `--dry-run` filing is
   still allowed for inspection.
6. **Wire the resolved redaction + serialization helpers into the persistence path** (TODOS routes
   these two nits explicitly to "the Stage-9 persistence path"):
   - **nit #3** — use `redactEvidenceObject(evidence)` (already in `defectFingerprint.mjs`) over the
     structured evidence object before any defect is serialized/filed (string-only `redactEvidence`
     would silently skip the object).
   - **nit #5** — use `serializeDedupedSignal(signal)` (already in `errorChannel.mjs`) to convert the
     `channels` Set → Array before any deduped signal is persisted (JSON.stringify drops a Set).
7. **Tests (strict TDD)** — mirror `githubIssuesStage.test.mjs` / `productDefectStore.test.mjs`
   (mkdtemp lifecycle): dedup-by-fingerprint collapses reproductions; adapter maps defect→issue shape
   incl. severity→label; flag OFF → report-only (no `gh`); flag ON + severity filter + `dryRun` →
   correct `gh` command, low-severity excluded; precision guard OFF by default refuses to file with a
   clear reason; redaction maps over nested evidence strings (no secret leaks incl. `authToken`);
   channels serialize to an Array. Full vitest suite stays green.

## Constraints

- **Report-only is the default.** Filing is opt-in (`--file-defects`) AND precision-gated. Never file
  without both the flag and a measured-precision signal (absent here → never auto-files).
- **No new defect dedup during capture** — dedup only at triage (Stage 8/9). Stage-6 capture stays
  fingerprint-tagged but un-deduped (avoids the circular-validation risk, design §10).
- Reuse the existing `github-issue-creator` + `gh issue create` path and its `dryRun` boundary; do not
  add a second filing mechanism.
- Pure logic vs effect separation; v20-safe APIs; additive + back-compatible.

## Out of scope (this item) — see SKIPPED.md

- **Actual holdout precision measurement** (Plan D eval harness + live defective build) — the guard is
  built; the measurement is not available here.
- **§6.9 execution→reservoir auto-ingestion** — spec non-goal, deferred.
- Per the user's instruction this turn: discovered issues are **reported in `ISSUE-REPORT.md`**, not
  filed as tickets.

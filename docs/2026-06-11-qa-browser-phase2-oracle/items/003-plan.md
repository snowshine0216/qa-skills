# 003 — Feedback + issue filing — Implementation Plan

> **For the impl subagent:** REQUIRED SUB-SKILL `superpowers:subagent-driven-development` /
> `test-driven-development`. STRICT TDD per task. Do NOT open a PR. Run from repo root; `nvm use 22`.

**Goal:** Surface product defects report-only (Stage 8) and add an **opt-in, env-gated,
precision-guarded** Stage-9 GitHub-issue filing path. Default = report-only (never auto-files).
Wire the already-resolved `redactEvidenceObject` (nit #3) + `serializeDedupedSignal` (nit #5) into the
output path. Spec: `items/003-spec.md` (design §6.6 / §6.9). **No `runStage` change** (env-var gates +
self-contained prompt section — consistent with items 001/002 deferred-runStage pattern).

**Tech:** Node 22 ESM, vitest. New pure module `defectTriage.mjs`; wiring in the qa-browser-test
`githubIssuesStage.mjs` wrapper + a conditional section in `finalReportBuilder.mjs`. The shared
`lib/github-issue-creator/stageRunner.mjs` stays UNCHANGED (no cross-skill coupling).

## Known shapes (verified)
- Suggestion/issue shape consumed by `fileIssuesForSuggestions(suggestions, {runId,runReportRelPath}, {selectionInput,dryRun,repo})`: `{ number, title, meta:{ category, severity, suggested_issue_title }, body }` (suggestionsParser requires those 3 meta keys).
- `redactEvidenceObject(value)` (defectFingerprint.mjs) — deep-maps redaction over nested strings.
- `serializeDedupedSignal(signal)` (errorChannel.mjs) — converts `channels` Set → Array.
- `readDefects(filePath)` (productDefectStore.mjs) — reads the JSONL, skips malformed lines.

---

### Task 1 — `defectTriage.mjs` core (NEW pure module)
Create `skills/qa-browser-test/scripts/lib/defectTriage.mjs` with:
- `SEVERITY_RANK = { critical:3, high:2, medium:1, low:0 }`.
- `dedupeDefectsByFingerprint(defects)` → collapse by `fingerprint`: keep the first occurrence, add
  `occurrences` (count), keep the earliest `detected_at`. Pure; returns a NEW array. (design §6.6 —
  dedup at triage only.)
- `filterDefectsBySeverity(defects, gate='high')` → keep defects with `SEVERITY_RANK[severity] >=
  SEVERITY_RANK[gate]`.
- `redactDefectForOutput(defect)` → `{ ...defect, evidence: redactEvidenceObject(defect.evidence),
  ...(defect.signal ? { signal: serializeDedupedSignal(defect.signal) } : {}), redaction_applied: true }`.
  (Wires nit #3 + nit #5; immutable.)
- `defectToSuggestion(defect, seq)` → `{ number: seq, title: defect.title, meta: { category:
  'product-defect', severity: defect.severity, suggested_issue_title: defect.title }, body:
  \`**Observed:** ${observed}\n\n**Expected:** ${expected}\n\n**Source:** ${source}${inv_id?…}\n\n**Evidence:** …\` }`.
- `decideDefectFiling({ fileDefects, precisionMeasured })` → `{ file, reason }`: `!fileDefects` →
  `{file:false, reason:'file-defects-not-enabled'}`; `fileDefects && !precisionMeasured` →
  `{file:false, reason:'precision-gate-not-met'}`; both true → `{file:true, reason:null}`.

- [ ] RED: `defectTriage.test.mjs` — dedupe collapses 3 same-fingerprint defects to 1 with
  `occurrences:3`; severity filter (gate 'high') keeps critical+high, drops medium+low;
  `redactDefectForOutput` redacts an `authToken=` in `evidence.network[0]` AND converts a
  `signal.channels` Set to an Array AND sets `redaction_applied:true`; `defectToSuggestion` yields the
  3 required meta keys + a body with observed/expected; `decideDefectFiling` truth table (3 cases).
- [ ] GREEN: implement. Import `redactEvidenceObject` from `./defectFingerprint.mjs`,
  `serializeDedupedSignal` from `./errorChannel.mjs`.

### Task 2 — Stage-9 wiring in the qa-browser-test wrapper (`githubIssuesStage.mjs`)
Extend `skills/qa-browser-test/scripts/lib/githubIssuesStage.mjs` `runGithubIssuesStage` (the
qa-browser-test wrapper, NOT the shared stageRunner): after delegating suggestions to `sharedRun`,
add a **defect pass**:
1. `readDefects(join(runDir,'product_defects.jsonl'))`. If none → no defect artifact, return (back-compat).
2. `deduped = dedupeDefectsByFingerprint(defects)`; `gated = filterDefectsBySeverity(deduped, gate)`;
   `redacted = gated.map(redactDefectForOutput)`.
3. Read env gates: `fileDefects = process.env.QA_BROWSER_FILE_DEFECTS === 'true'`;
   `gate = process.env.QA_BROWSER_DEFECT_SEVERITY_GATE || 'high'`;
   `precisionMeasured = process.env.QA_BROWSER_DEFECTS_PRECISION_MEASURED === 'true'`.
   `decision = decideDefectFiling({ fileDefects, precisionMeasured })`.
4. **Always** write `product_defects_triage.json` = `{ total: defects.length, deduped: deduped.length,
   gated: redacted.length, severity_gate: gate, filing_decision: decision, defects: redacted }`
   (the report-only surface).
5. If `decision.file`: `redacted.map(defectToSuggestion)` → `fileIssuesForSuggestions(...,{selectionInput:'all',
   dryRun, repo})`; record into `product_defects_filed.json`. Else: write `product_defects_filed.json`
   = `{ filed:[], skipped: decision.reason }` (report-only / refused).
- Add optional params to the wrapper signature (`fileDefects`, `defectSeverityGate`,
  `defectsPrecisionMeasured`, `dryRun`) that DEFAULT to the env reads, so tests can inject without env.
- [ ] RED: extend `githubIssuesStage.test.mjs` (mkdtemp pattern) — (a) defects present + gates OFF →
  `product_defects_triage.json` written with `filing_decision.reason==='file-defects-not-enabled'`, NO
  issues filed; (b) fileDefects ON but precisionMeasured OFF → `reason==='precision-gate-not-met'`, not
  filed; (c) fileDefects ON + precisionMeasured ON + dryRun → triage written, defects adapted + a
  dry-run `gh` command produced (filed records present), low-severity excluded; (d) no
  product_defects.jsonl → no triage artifact, suggestions path unaffected.
- [ ] GREEN. Keep the existing suggestions delegation (`sharedRun`) intact + unchanged.

### Task 3 — Stage-8 report: conditional Product Defects section (`finalReportBuilder.mjs`)
Add to the `buildFinalReportPrompt` output an instruction block: "**Product Defects (report-only):** if
`product_defects_triage.json` exists in the run dir, add a Product Defects section listing each
deduped defect (severity, title, observed vs expected, evidence pointers, occurrences). These are
report-only — do NOT file issues from the report." Conditional on file existence (the agent checks);
no new required param, no `runStage` change.
- [ ] RED: extend `finalReportBuilder.test.mjs` (create if absent) — the prompt string contains
  "Product Defects" + "report-only" + "product_defects_triage.json".
- [ ] GREEN: add the instruction lines to the prompt array.

### Task 4 — docs: record the precision-gate operating contract
Append a short note to `skills/qa-browser-test/SKILL.md` (or the run dir's PROGRESS evidence) that
Stage-9 defect filing is **off by default** and requires BOTH `QA_BROWSER_FILE_DEFECTS=true` AND
`QA_BROWSER_DEFECTS_PRECISION_MEASURED=true` (the latter only legitimately set after Plan-D holdout
precision measurement — see SKIPPED.md). Doc only.
- [ ] Add the note (no test). Keep it short.

---

## Final verification
- `npx vitest run skills/qa-browser-test/scripts/test/` from repo root — all green (give totals).
  Also run `lib/github-issue-creator` tests if present (`npx vitest run lib/github-issue-creator/tests/`).
- `git status --short` — confirm `defectTriage.mjs` + test TRACKED (gitignore footgun → `git add -f`).
- Confirm the suggestions filing path is unchanged (existing githubIssuesStage tests still green) and
  that with no env gates set, ZERO defect issues are filed (report-only default).
- Report (<250 words): branch, commit SHAs, per-file test counts, suite total, deviations, status.

**Acceptance recap:** defect dedup/filter/redact/adapt/precision-guard are pure + unit-tested; the
wrapper writes a report-only `product_defects_triage.json` always and only files behind
`QA_BROWSER_FILE_DEFECTS` + `QA_BROWSER_DEFECTS_PRECISION_MEASURED` (both default off → never
auto-files here); redaction (nit #3) + channels-serialization (nit #5) wired; Stage-8 report surfaces
defects report-only; no `runStage` change; shared stageRunner untouched; full suite green.

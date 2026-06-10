Verdict: PASS-WITH-NITS

Source: /ship steps 8+9 (pre-landing parallel review + adversarial review)
Reviewers: pr-review-toolkit:code-reviewer, pr-review-toolkit:silent-failure-hunter, general-purpose (adversarial)
Diff reviewed: autodev/qa-browser-defect-detection-feature...claude/qa-browser-defect-detection-001 (5 lib modules + 5 test files)

## Blockers / latent bugs — ALL FIXED pre-push (commit e7c21501)

1. **[security] `redactEvidence` leaked `Authorization: Basic <b64>`** — defectFingerprint.mjs auth-header
   rule value pattern `[^\s,;]+` stopped at the first space, exposing the base64 credential (only Bearer
   was tested). FIXED: pattern → `[^\r\n]+` (fail-closed; redacts to end of line). New test:
   `redacts Basic auth credentials`.
2. **[robustness] `applyAllowlist` crashed the whole batch on a malformed `messagePattern` regex** —
   `new RegExp(rule.messagePattern)` was unguarded; one bad config rule threw a SyntaxError and dropped
   every signal, violating the module's unknown→kept invariant. FIXED: pure `compileMessageTest()` helper
   wraps the compile in try/catch (malformed → never matches → signal kept). New test:
   `keeps signals when a rule has an invalid regex (no crash, unknown→kept)`.
3. **[convention] `classifyIntermittency` mutated a Map value in place** — `entry.reproductions += 1`
   violates CLAUDE.md immutability (which overrides the skill). FIXED: immutable spread update. Existing
   3 intermittency tests still green.

Post-fix suite: 30 passed across 5 files (28 + 2 new). Re-verified by orchestrator.

## Nits — deferred (do NOT block; tracked in TODOS.md → "qa-browser-test Phase 1 defect-detection — deferred review nits (v0.15.14.0)")

- `status: 0` vs `null` cross-channel dedup gap (Plan C normalizer's job — it produces the ErrorSignal shape).
- `canonicalUrl` relative/malformed-URL fallback skips query-sort (real adapter URLs are absolute).
- `redactEvidence` is string-only by contract; structured-evidence redaction is the Stage-9 persistence plan's job.
- `readDefects` aborts on one corrupt JSONL line with no line context (loud, not silent — hardening deferred).
- `dedupeSignals` `channels` Set is lost by JSON.stringify (serialization is a later plan's concern).

Rationale: these are deliberate Plan-A scoping decisions (pure detection logic; the ErrorSignal shape is
normalized upstream by the not-yet-written Plan C live adapter), not defects in the foundation.

## Rejected (false positive)

- code-reviewer claimed the Bearer regex class `[A-Za-z0-9._~+/-]` contains an unintended comma range.
  The trailing `-` (immediately before `]`) is a literal, not a range operator. No bug — not changed.

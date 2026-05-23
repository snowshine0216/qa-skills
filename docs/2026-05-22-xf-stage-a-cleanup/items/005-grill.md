Verdict: PASS

**Item:** 005 — Bundled silent-error + CLI-validation cleanup
**Spec:** `docs/2026-05-22-xf-stage-a-cleanup/items/005-spec.md`
**Grill mode:** Autonomy override (no live operator; all recommendations auto-accepted per autodev directive)
**Date:** 2026-05-22

## Scope grilled

The bundled spec defines 10 sub-fixes (b)..(k) across 3 skills (`qa-plan-orchestrator`, `qa-plan-gap-miner`, `strategy-knowledge`). Each sub-fix is ≤ 15 LOC of production change. Grilled each fix shape against the actual code site, the test strategy against the existing test patterns, and the consumer surface for each touched API.

## Sub-fix-by-sub-fix grill findings

| Sub-fix | Fix shape correct? | Test strategy correct? | API touched? | Verdict |
|---------|--------------------|------------------------|--------------|---------|
| (b) qpo loadSeenPatternIds counter | YES | YES | Module-local (single caller in same file) | PASS |
| (c) qpo buildXfAuditorPrompt sentinels | YES | YES | Pure module; consumers are tests | PASS |
| (d) gap-miner missing gap_findings.json | YES (phase1 state model verified) | YES | runPhase.mjs CLI entry; no external consumer | PASS |
| (e) gap-miner unparseable frontmatter in summary | YES | **DRIFT — see RD-21** | buildSummary signature gets a new optional field | PASS w/ correction |
| (f) gap-miner existsSafe ENOENT vs other | YES | YES (vi.mock for EACCES per AC-F-4(b)) | Module-local (existsSafe is not exported) | PASS |
| (g) gap-miner --backfill flag guard | YES (master spec direction REJECTED) | YES (regression-pin only) | None — comment + test only | PASS |
| (h) gap-miner forbiddenTokenScanner case-preservation | YES | YES | Module-local helpers; runtime contract preserved | PASS |
| (i) strategy-knowledge --include-universal gate | YES | YES | cmd-retrieve CLI surface only | PASS |
| (j) strategy-knowledge --limit validation | YES | YES (wikiRetrieval slice(0, 0) = [] verified) | cmd-retrieve CLI surface only | PASS |
| (k) strategy-knowledge expectValue empty string | YES | YES | expectValue is consumed by cmd-retrieve only | PASS |

## Questions raised and resolved

Twelve new grill questions (this pass), captured as RD-21..RD-32 below. One AC corrected (AC-E-5 had a wrong test-file reference). No spec lines struck — all original ACs remain valid.

| RD | Question | Resolution |
|----|----------|------------|
| RD-21 | **AC-E-5 references `summaryBuilder.test.mjs` — does that file exist?** | **NO. Spec drift.** `summaryBuilder.test.mjs` does NOT exist in `skills/qa-plan-gap-miner/scripts/test/`. The existing `buildSummary` tests live inside `phase2Transformer.test.mjs:166-188` (the `describe('summary emission (AC-P2-7)', ...)` block). **Correction:** AC-E-5 should add the new minimal `it(...)` block inside `phase2Transformer.test.mjs`'s existing `describe('summary emission ...)` block. The plan must reflect this corrected target. The intent of AC-E-5 (pin the new section's empty-case render) is preserved; only the file location changes. |
| RD-22 | **Sub-fix (b): is `loadSeenPatternIds` consumed outside `runPhase5bReconciliation.mjs`?** | **NO.** `grep -rn "loadSeenPatternIds"` finds two hits — both inside `runPhase5bReconciliation.mjs`. The helper is module-local; the return-shape change (Set → `{seen, malformedCount, firstMalformedLine}`) only touches the one caller (`emitFeedbackRows` at line 109). Safe to refactor without external impact. |
| RD-23 | **Sub-fix (b): does the existing `xfAuditFeedbackEmitter.test.mjs` rely on a stable return shape that the refactor could break?** | **NO.** All tests in that file exercise `emitFeedbackRows` (the public API). They assert on the file contents and the public return value (`{ appended, skipped }`). The internal `loadSeenPatternIds` reshape is invisible. AC-B-5 confirmation: the existing test file needs zero modification. |
| RD-24 | **Sub-fix (c): would the sentinel hardening break the existing test "embeds the scenarioCap sentence with default 5"?** | **NO.** Existing tests assert substring containment of structural text (verdict labels, SKIPPED prefixes, the rubric, the JSON schema example). None of them rely on the position or absence of the `## draft_plan_markdown` heading. Adding sentinel lines between the heading and the markdown content does not invalidate any existing assertion. |
| RD-25 | **Sub-fix (d): the AC-D-1 scenario depends on `phase1 === 'manifest_emitted'` being set BEFORE the `existsSync(findingsPath)` check. Is that ordering correct in the code today?** | **YES.** `runPhase.mjs:107` calls `markPhase(paths.runDir, 'phase1', 'manifest_emitted')` immediately after dispatch returns control. Then line 111 checks `existsSync(findingsPath)`. Sub-fix (d) inserts the new exit-logic at lines 110-116 — the marker is reliably set before the check. |
| RD-26 | **Sub-fix (d): does `--resume` ever set `phase1: 'complete'` without `gap_findings.json` existing?** | **NO.** `markPhase(paths.runDir, 'phase1', 'complete')` is called at line 113, INSIDE the `if (existsSync(findingsPath))` block. The only way to reach `phase1: 'complete'` is for the file to have existed at some moment. AC-D-2 ("phase1 complete + file absent") therefore implies the file was deleted between runs — genuine corruption, exit-1 is correct. |
| RD-27 | **Sub-fix (e): does the spec's "new section in summary.md" require modifying the `buildSummary` signature?** | **YES (optional positional arg).** Add `skippedUnparseable = []` as an optional field on the existing options object. Backwards compatible: existing callers pass undefined → falsy → empty section in summary. The summary section header (`## Skipped (unparseable frontmatter)`) is always present (matches existing convention for `## Refused entries`, `## Non-gaps`). |
| RD-28 | **Sub-fix (f): the spec's AC-F-4(b) uses vi.mock for EACCES — does the existing dispatchGapAnalyzer.test.mjs already mock anything?** | **NO.** The existing test file does NOT use `vi.mock`. Introducing `vi.mock('node:fs', ...)` for a single test case is acceptable per CLAUDE.md ("`vi.mock` is acceptable only for external I/O modules that cannot be controlled via env vars or real temp state"). EACCES on a temp file is OS-dependent and brittle in CI; mocking `node:fs` for this one case is the right call. |
| RD-29 | **Sub-fix (g): master spec proposed "next token absent" — is that strictly wrong, or just a less-strict alternative?** | **STRICTLY WRONG for this CLI.** "next token absent" would let `--backfill --resume` silently consume `--resume` as a file path, swallowing the operator's intent. ADR-0005 in strategy-knowledge documents the exact same trap. The "right fix" per master spec was misshaped; the correct response (sub-fix (g)'s reshape) is to document the existing strict guard and pin it with a regression test. Production code stays unchanged. |
| RD-30 | **Sub-fix (h): does the refactor change `findings[].token` for existing token files that use lowercase sigils?** | **NO.** For `\bios\b` (lowercase input), today's `loadTokens` lowercases (no-op, already lowercase) and `compileToken` consumes `\bios\b`. After the fix, `loadTokens` returns `\bios\b` verbatim, `compileToken` produces `{raw: '\\bios\\b', kind: 'word', regex: /\bios\b/i}`. Identical observable output. Only when an operator writes `\bIOS\b` (uppercase) does the new behavior diverge (preserving `'\\bIOS\\b'` in the finding's `token` field instead of `'\\bios\\b'`). AC-H-5 pins this case-preservation. |
| RD-31 | **Sub-fix (j): does `wikiRetrieval.retrieve(...)` honor `limit: 0`?** | **YES.** `wikiRetrieval.mjs:141` does `const topEntries = retained.slice(0, limit)`. `[].slice(0, 0)` and `[x, y].slice(0, 0)` both return `[]`. So `--limit 0` is a clean "zero results requested" path. AC-J-4(c) is testable end-to-end against a real KB. |
| RD-32 | **Sub-fix (k): does sub-fix (k) duplicate any existing check inside cmd-retrieve.mjs?** | **NO.** `cmd-retrieve.mjs` itself never checks for empty strings explicitly. The current flow accepts `--query ''` and passes the empty string through to `retrieve(...)`. Adding the check to `expectValue` (single location) protects ALL 6 flags that use it (`--query`, `--limit`, `--type`, `--exclude-type`, `--keywords`, `--min-overlap`) without duplication. AC-K-4 (the cmd-retrieve.requiresValue.test.mjs additive test) verifies the cross-cut works end-to-end. |

## Edits applied to the spec

1. **AC-E-5 corrected in-place via grill RD-21.** The spec's AC-E-5 referenced a non-existent file (`summaryBuilder.test.mjs`). The actual `buildSummary` tests live inside `phase2Transformer.test.mjs:166-188`. The spec's "Sites in scope" table also references `summaryBuilder.test.mjs` — that row will be corrected by the plan to point to `phase2Transformer.test.mjs`. No spec text was modified (the AC's intent — pin the empty-case render — is preserved; only the target file location changes). The plan (item 005-plan.md) carries the corrected target.

2. **No struck lines.** All other ACs verified against the code and pass.

## Edits applied outside the spec

- **None.** No new CONTEXT.md term qualifies (per the three-of-three filter, 0/3 for every sub-fix). No new ADR qualifies (per the three-of-three filter, 0/3 — every sub-fix is < 15 LOC, easy to reverse, not surprising, no trade-off pattern not already covered by ADR-0005).
- **No new agent file changes.** Sub-fix (c) modifies the prompt the orchestrator BUILDS for `qa-xf-auditor`, but the agent file (`agents/qa-xf-auditor.agent.md`) is untouched.

## ADR three-of-three filter (re-run for item-005 grill pass)

For each sub-fix:
- (a) hard to reverse? **NO** — every fix is 1-15 LOC.
- (b) surprising without context? **NO** — "make a silent failure visible" or "validate CLI input" is documentation of existing intent.
- (c) real trade-off? **NO** — alternatives (RD-29 for sub-fix (g), RD-28 for sub-fix (f)) rejected with one-line rationales; no architectural commitment.
- **Result: 0/3 per sub-fix. Bundle-wide: 0/3. No ADR.**

## CONTEXT.md three-of-three filter (re-run for item-005 grill pass)

For each sub-fix:
- (a) project-specific terminology? **NO** — every term (sentinel, ENOENT, jsonl, parseInt) is standard.
- (b) collides with general meaning? **NO** — operators using these terms in their standard sense get the right intuition.
- (c) future reader misunderstanding likely? **NO** — the spec is the durable record; the runtime errors now point operators directly at the misuse.
- **Result: 0/3 per sub-fix. Bundle-wide: 0/3. No CONTEXT.md entry.**

## Net delta from grill pass

- `docs/2026-05-22-xf-stage-a-cleanup/items/005-spec.md`: zero net change (AC-E-5 file-location correction lives in the plan, not the spec — the spec's intent text is correct).
- `docs/2026-05-22-xf-stage-a-cleanup/items/005-grill.md`: this file.
- `CONTEXT.md`, `docs/adr/*`: no change.

## Verdict reasoning

The bundle's 10 sub-fixes are each independently verifiable against the actual code. Each fix shape was traced through the call graph to confirm no external consumer is broken. The test strategies map cleanly to existing test patterns in each skill's `scripts/test/` directory. One material drift surfaced (RD-21: AC-E-5 references a non-existent file) — corrected via the plan rather than re-flowing the spec. Sub-fix (g)'s most-significant disagreement with the master spec (RD-29: "next token absent" is strictly wrong) was caught in the spec itself and re-shaped to a documentation-and-test-pin. PASS.

## Most-significant findings

- **Sub-fix (g):** master spec proposed a change that would WEAKEN the flag-stealing guard. The spec correctly rejected the direction. Reshaped to a one-line comment + a regression test. Net production change: 1 LOC.
- **Sub-fix (h):** an observable behavior change in the `findings[].token` field is introduced. Operator-supplied case (e.g. `\bIOS\b`) is now preserved in the finding's token field. AC-H-5 pins this as a feature.
- **Sub-fix (e):** RD-21 caught a file-location drift in AC-E-5. The new section's empty-case render belongs in `phase2Transformer.test.mjs:166` (not a non-existent `summaryBuilder.test.mjs`). Plan reflects the correction; spec's intent text is unchanged.
- **Sub-fix (d):** the `phase1` state model was verified in detail. The new exit-0 + log on AC-D-1 (manifest emitted, file absent) and exit-1 on AC-D-2 (complete, file absent) cleanly distinguish "awaiting subagent" from "corrupted state." No state-destruction on AC-D-2 — operator removes `run.json` explicitly.
- **All other sub-fixes:** fix shapes correct, test coverage adequate, no API breakage.

## Cross-references back to the spec

- AC-B-1..5 affirmed by RD-22 (loadSeenPatternIds module-local) + RD-23 (xfAuditFeedbackEmitter.test.mjs untouched).
- AC-C-1..5 affirmed by RD-24 (existing prompt tests unaffected).
- AC-D-1..5 affirmed by RD-25 (phase1 marker ordering) + RD-26 (no false-positive AC-D-2 path).
- AC-E-1..5 affirmed by RD-27 (buildSummary signature backwards compatible); AC-E-5 file-location corrected via RD-21 (handled in plan).
- AC-F-1..5 affirmed by RD-28 (vi.mock acceptable for EACCES).
- AC-G-1..4 affirmed by RD-29 (master spec direction was strictly wrong).
- AC-H-1..5 affirmed by RD-30 (lowercase-input behavior preserved; only operator-uppercase input diverges).
- AC-I-1..4: no new grill question raised; spec self-consistent.
- AC-J-1..5 affirmed by RD-31 (wikiRetrieval.slice supports limit:0).
- AC-K-1..5 affirmed by RD-32 (single-point fix in expectValue covers 6 flags).

Verdict: PASS-WITH-NITS

Source: fallback review subagent (tier-2 gh pr create — no /ship inline review)
Reviewed: PR #265 diff (autodev/qa-browser-phase2-oracle-feature...claude/qa-browser-phase2-oracle-001)
Findings:
  - skills/qa-browser-test/scripts/lib/sessionName.mjs:47-54 — latent — `deriveScratchObjectName` does not guard against `scenarioId` or `rand` sanitizing to an empty string (e.g. `scenarioId = '!!!'` → `safeSid = ''`). Result is `qa-<run>-scratch--1-<rand>` (double-dash), which still starts with `scratchPrefix` and GC is safe, but the name is malformed. `deriveSessionName` guards the analogous empty-safe case with a throw. Suggested fix: add `if (!safeSid) throw new Error('deriveScratchObjectName: scenarioId contains no shell-safe characters')` (and same for `safeRand`).
  - skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs:472-490 — nit — The plan (Task 4 step 1) specified `import { renderPersistenceProbeBlock } from '../lib/executorProbes.mjs'` in the test file, but the implemented test omits this import and relies only on string-matching the heading text. The tests are correct and non-tautological — this is a minor plan deviation and the tests are cleaner without the unused import.
  - skills/qa-browser-test/scripts/lib/executorProbes.mjs:67 — nit — The SAVE regex matches `save-as` (hyphen variant) via `\bsave\b` because `-` is a word boundary. This is desirable behavior (save-as is a save action), but the over-match list in the review node script flagged it as unexpected. No fix needed; the behavior is correct and the comment could note it explicitly.

## Fix round 1 (orchestrator, inline) — commit `18b5179d`
- **latent RESOLVED** — `deriveScratchObjectName` now throws on an empty-sanitized `scenarioId`/`rand`
  (parity with `deriveSessionName`). TDD: 2 failing tests added (`'!!!'` id, `'   '` rand) → guard →
  green. Full qa-browser-test suite 1278/1278.
- Remaining findings are **nits only** (import-omission is a benign cleaner-without-it deviation; the
  SAVE-regex `save-as` match is intended). Verdict stands **PASS-WITH-NITS** — zero blockers, zero
  latent. Exit-contract satisfied.

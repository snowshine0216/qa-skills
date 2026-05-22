# Item 003 Code Review — `qa-plan-gap-miner` skill scaffolding

**PR:** #208  
**Branch:** `claude/xf-augmentation-003` vs `autodev/xf-augmentation-feature`  
**Reviewer:** autodev code-review subagent  
**Date:** 2026-05-21  
**Verdict:** PASS

---

## Summary

33 files, ~2979 LOC for a brand-new skill. The LLM-vs-plumbing boundary is clean — AC-P1-6 grep confirmed zero hits for `callBridge`/`runManifest`/`runSubagent` across all of `scripts/lib/`. Phase 2 transformer purity is solid on the three verdict paths and the deprecated-chain refusal. Agent files are byte-identical; `model: opus` present; full schema and verdict table verbatim. All 47 tests pass. Forbidden-tokens guard fires correctly on planted violations.

**Blockers: 0**  
**Latent: 2**  
**Nits: 5**

---

## Findings

### Latent Issues

#### L-1: `processAdditiveVerdict` does not gate on `existing.patternIds.includes(pattern_id)` (phase2Transformer.mjs:78)

**File:** `skills/qa-plan-gap-miner/scripts/lib/phase2Transformer.mjs:78`

Spec AC-P2-4 states the planner should only emit an `append_source_evidence` entry for findings where `existing.patternIds.includes(pattern_id)`. The implementation only checks for `status === 'deprecated'`, not for existence. If the subagent halluccinates `verdict: reinforce_additive` for a non-existing pattern_id:

- The transformer emits an `appends` entry with `refuseReason: null` (no documented refusal).
- `applyGapFindingsToFs.mjs:44` has a `!existsSync(absPath)` check that silently warns and skips.
- The skip does NOT appear in the `summary.md` "Refused entries" section, making it invisible to the operator.

The spec requires such a case to be surfaced as a documented refusal in the summary's "Refusals" section. The current behavior silently discards it as a console warning.

**Severity: Latent** — only exercised on a misbehaving subagent, not in normal operation. No test covers this path.

**Fix:** Add `if (!existing.patternIds.includes(pattern_id))` guard in `processAdditiveVerdict` returning an `append_source_evidence` entry with a populated `refuseReason`.

---

#### L-2: AC-AGENT-4 violated — agent file contains forbidden token `ios` as substring (qa-gap-analyzer.agent.md:30,64)

**Files:** `.github/agents/qa-gap-analyzer.agent.md:30,64` and `.claude/agents/qa-gap-analyzer.agent.md:30,64`

AC-AGENT-4 requires: "No string from `forbidden-tokens.txt` appears in either copy of `qa-gap-analyzer.agent.md` (case-insensitive grep)." The agent file retains the full ADR-0004 mutating-fields list including `applies_to_scenarios` and `applies_to_keywords`, both of which contain `ios` as a substring. Confirmed:

```bash
grep -in "ios" .github/agents/qa-gap-analyzer.agent.md
# → line 30: ...applies_to_scenarios, applies_to_keywords...
# → line 64: ...applies_to_scenarios, applies_to_keywords...
```

The PR body acknowledges that deviation #2 (prompt builder abbreviates to avoid `ios`) exists precisely because of this substring collision — but then leaves the full list in the agent file, where AC-AGENT-4 says it must not appear.

The `noFeatureCoupling.test.mjs` guard does NOT scan agent files (per §9 invariant), so this is not CI-caught. AC-AGENT-4 explicitly says the check is "enforced by the QA phase's adversarial check."

**Severity: Latent** — the `ios` token in `applies_to_scenarios` is an ADR-defined term, not a feature-specific coupling. However, the AC is clear and the PR body's rationale for deviation #2 (abbreviate in prompt builder to satisfy the guard) implicitly concedes this is a real constraint that was half-applied.

**Fix options:** Either (a) rewrite `applies_to_scenarios`/`applies_to_keywords` to `applies_to_scen`/`applies_to_kwds` in both agent file copies, or (b) record in the agent file that `ios`-bearing field names are ADR terms exempt from the banned-feature-name policy, and update AC-AGENT-4 accordingly. Option (b) requires a spec amendment.

---

### Nits

#### N-1: `summaryBuilder.mjs` section headings and format diverge from AC-P2-7 spec

**File:** `skills/qa-plan-gap-miner/scripts/lib/summaryBuilder.mjs:28`

Spec AC-P2-7 specifies:
- `## Updated articles (reinforce_additive)` — impl has `## Reinforced articles (additive)`
- `## Superseding drafts (reinforce_mutating)` — NOT present; reinforce_mutating writes are folded into `## Emitted articles (new)` (both produce `write_new` entries)
- Table format (`| pattern_id | path | defects |`) — impl uses bullet list format

The data is all present; the labeling is non-spec. Operators following the AC-P2-7 section names won't find the expected headings. No functional bug — just a documentation/observability divergence.

---

#### N-2: `appends` planner shape omits `bumpVersionFrom`/`bumpVersionTo`/`preserveStatus` fields (phase2Transformer.mjs)

Spec AC-P2-4 defines the pure planner's `appends` entry shape as including `bumpVersionFrom`, `bumpVersionTo`, and `preserveStatus`. The implementation omits these — version-bumping is delegated to `applyGapFindingsToFs.mjs` which reads the current version from disk. This is functionally correct (version bump happens) but the planner's output shape does not match the spec's contract. Tests in `phase2Transformer.test.mjs` verify the append entry shape but don't assert those fields, so the deviation is hidden.

---

#### N-3: `SKILL.md` telemetry epilogue omits `--source "skill-tool"` (SKILL.md:71)

**File:** `skills/qa-plan-gap-miner/SKILL.md:71`

CLAUDE.md (repo root) "Telemetry" section requires: `"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-plan-gap-miner" "<outcome>" --source "skill-tool" 2>/dev/null || true`. Spec AC-X-6 also requires `--source "skill-tool"`. The SKILL.md epilogue omits `--source`. Note: `skills/rca/SKILL.md` (the structural prototype) also omits it, so this is consistent with the prototype, but inconsistent with AC-X-6 and CLAUDE.md. `strategy-knowledge/SKILL.md` has the `--source` flag correctly.

---

#### N-4: `vitest` listed under `dependencies` instead of `devDependencies` (package.json:11)

**File:** `skills/qa-plan-gap-miner/package.json:11`

`vitest` is a test runner and belongs in `devDependencies`. `skills/qa-plan-orchestrator/package.json` correctly places `vitest` in `devDependencies`. Non-breaking (fire-and-forget `npm test` still works) but wrong packaging convention.

---

#### N-5: AC-P1-6 test reads source file via a fragile path construction (dispatchGapAnalyzer.test.mjs:64)

**File:** `skills/qa-plan-gap-miner/scripts/test/dispatchGapAnalyzer.test.mjs:64`

The test that asserts no `callBridge`/`runManifest`/`runSubagent` imports does so by reading the source file as text using `import.meta.url.replace('file://', '').replace(/\/scripts\/test\/[^/]+$/, '')` to reconstruct the path. This works but is brittle (would break if the test is moved or the directory structure changes). The AC-P1-6 check would be more robust as a dedicated bash script or a static `import('../lib/dispatchGapAnalyzer.mjs')` + `Object.keys(module)` inspection. Minor fragility only.

---

## Spot-checks

### LLM boundary (Priority 1)
- Read every line of `scripts/lib/dispatchGapAnalyzer.mjs`. Imports: `readFileSync`, `writeFileSync`, `statSync` from `node:fs`; `join` from `node:path`; `buildGapMinerPrompt`; `buildGapMinerManifest`. No spawn-bridge import. **CLEAN.**
- `grep -rn "callBridge|runManifest|runSubagent" scripts/lib/` — **zero matches.**
- `buildGapMinerManifest.mjs` is pure (no fs, no spawn). Returns `{ requests: [{ openclaw: { agentName, args } }] }` shape matching the canonical `compileManifestBuilder.mjs` pattern. No `model:` field. **CORRECT.**

### Phase 2 transformer purity (Priority 2)
- `applyGapFindings(findings, existing, now, runId)` — no fs, no env reads. Returns `{ writes, appends, errors }`. All internal helpers (`processNewVerdict`, `processAdditiveVerdict`, `processMutatingVerdict`) return new objects; no argument mutation. **PURE.**
- `verdict: new` + no existing → `write_new` with `buildNewContent` overwriting invariants (type, status, created_by, version, created_at). **CORRECT per AC-P2-2.**
- `verdict: new` + existing pattern → `write_new` with `refuseReason`, `content: null`. **CORRECT per AC-P2-3.**
- `verdict: reinforce_additive` + published → `append_source_evidence` with `sourceEvidenceEntry`. **CORRECT per AC-P2-4.**
- `verdict: reinforce_additive` + deprecated → `append_source_evidence` with `refuseReason`, `sourceEvidenceEntry: null`. **CORRECT per AC-P2-6.**
- `verdict: reinforce_mutating` + published superseded → `write_new` with `buildMutatingContent` (includes `supersedes`). **CORRECT per AC-P2-5.**
- `verdict: reinforce_mutating` + deprecated superseded (checked via `oldStatus = existing.statuses[oldId]`) → `write_new` with `refuseReason`. **CORRECT — implementation is more precise than AC-P2-6 spec text which uses `finding.pattern_id` for both cases.**

### Refuse-to-overwrite (Priority 3)
- `processNewVerdict` checks `existing.patternIds.includes(pattern_id)` BEFORE building content. If it matches, returns `refuseReason` with `content: null`. **CORRECT — check is before the write.**

### Spawn-manifest shape (Priority 4)
- `buildGapMinerManifest` returns `{ requests: [{ openclaw: { agentName: 'qa-gap-analyzer', args: { label, task, output_file, output_format: 'json' } } }] }`. Matches `compileManifestBuilder.mjs` canonical shape exactly. No `model:` on manifest entry. **CORRECT per AC-P1-1.**

### --resume semantics OQ-6 (Priority 5)
- `runPhase.mjs:81-94`: on `--resume`, `validateInputs` is called every invocation before deciding to use existing `run.json`. `loadExistingPatterns` is also re-executed. Only phase completion state is restored from `run.json`. **CORRECT per OQ-6.**

### Agent file (Priority 6)
- `model: opus` present. Role section names agent as "gap miner — not a planner, not a reviewer." §5.4 schema embedded verbatim (including `non_gaps`). Verdict table present (3 rows: new / reinforce_additive / reinforce_mutating) with full mutating-fields list. "No commentary, no markdown fences, no chain-of-thought outside the JSON body" instruction present at both lines 8 and 87. Frontmatter contract references `_template.md` + four ADRs as specified by AC-AGENT-3. "What NOT to do" section covers all 5 bullet points from AC-AGENT-3. **CORRECT modulo L-2 (`ios` substring).**

### Forbidden-tokens guard (Priority 7)
- `forbiddenTokenScanner.mjs`: substring match (case-insensitive via `.toLowerCase()`). Loads tokens from a real file (not inline). Returns `{ file, line, token }` per finding. Guard test (`noFeatureCoupling.guard.test.mjs`) validates: fire on planted violation, case-insensitive substring match, blank/comment lines ignored, out-of-scope dirs not scanned.
- Live guard (`noFeatureCoupling.test.mjs`) scans `scripts/lib/` (not tests/fixtures/benchmarks/agent files). **CORRECT.**
- All 8 seed tokens verified present in `forbidden-tokens.txt`. **CORRECT.**
- `ios` does NOT appear in `scripts/lib/` (confirmed via grep). **CLEAN.**

### FP-style (Priority 8)
- Pure modules (`resolveInputs`, `validateInputs`, `buildGapMinerPrompt`, `buildGapMinerManifest`, `phase2Transformer`, `summaryBuilder`, `forbiddenTokenScanner`): no fs side effects, no env reads, no mutations of arguments. **CLEAN.**
- I/O modules (`loadExistingPatterns`, `dispatchGapAnalyzer`, `applyGapFindingsToFs`, `runManifestState`): fs is at the edge. No hidden I/O in pure callers. **CLEAN.**
- `let` usage: `applyGapFindingsToFs:23` (`let successCount = 0`), `forbiddenTokenScanner:37` (`for let i`). Both acceptable (local mutable counters, not module-level state). **CLEAN.**

### run.sh thinness (Priority 9)
- 33 lines. Handles `--help` in bash (exits 0), delegates everything else to `node "${SCRIPT_DIR}/runPhase.mjs" "$@"`. No business logic in bash. NVM sourced. `set -Eeuo pipefail`. **CORRECT.**

### Test discipline (Priority 10)
- Real `mkdtempSync` in `loadExistingPatterns.test.mjs`, `noFeatureCoupling.guard.test.mjs`, `dispatchGapAnalyzer.test.mjs`, `run.backfill.test.mjs`. No module mocks for modules-under-test. Subprocess smoke tests for `run.sh`. Pure function tests use injected values. **CORRECT.**

### Three documented deviations (Priority 12)
1. `ISSUE_KEY_RE = /^[A-Z][A-Z0-9]*-\d+$/` allows single-letter prefixes (`X-1`) vs spec's `^[A-Z][A-Z0-9]+-\d+$` (2+ chars). The test fixtures use `X-1` throughout; the deviation is fixture-correct and does not affect production keys. **SENSIBLE — NIT at most.**
2. Prompt builder abbreviates mutating-fields list to avoid `ios` substring. Agent file retains full list. Since the LLM reads the agent file (not the task prompt) for the field list, **no correctness impact on agent quality.** The missing `applies_to_scenarios`/`applies_to_keywords` in the prompt template is a documentation gap not a behavioral one. **SENSIBLE as deviation; covered by L-2 for the agent file side.**
3. `dispatchGapAnalyzer.mjs` doc comment paraphrases `callBridge`/`runManifest`/`runSubagent` — but these words are not in `forbidden-tokens.txt`; they're in the AC-P1-6 grep test assertion. The comment says "No LLM dispatch here" which is clear and doesn't touch the guard. **HARMLESS; the deviation description is slightly misleading but the code is fine.**

---

## Reasoning

**No blockers.** The two highest-risk areas are clean:
1. The LLM boundary — `dispatchGapAnalyzer.mjs` emits a manifest and exits; no live dispatch in skill code.
2. Phase 2 transformer purity — pure function returning a plan, fs applier executes it. All three verdict paths and both deprecated-chain cases are correctly handled.

The two latent issues are subagent-defense cases that only matter when the LLM misbehaves:
- L-1: a hallucinated `reinforce_additive` for a non-existing pattern silently skips rather than refusing with a documented reason.
- L-2: the agent file technically violates AC-AGENT-4 via an ADR field name containing `ios` as a substring.

Neither prevents normal operation. Both are worthy of a follow-on fix but do not block shipping this scaffolding item.

The nits are cosmetic: summary section headings, planner plan shape, telemetry flag, package.json section, and test path construction.

---

## Resolution (2026-05-21)

**Verdict updated: PASS-WITH-NITS → PASS** (both latent bugs resolved; nits remain as acknowledged follow-on work).

### L-1 resolved

Added an existence guard at the top of `processAdditiveVerdict` in `skills/qa-plan-gap-miner/scripts/lib/phase2Transformer.mjs`. Before attempting an append, the function now checks `!existing.patternIds.includes(pattern_id)` and, if the pattern is absent, returns an `append_source_evidence` entry with `sourceEvidenceEntry: null` and a documented `refuseReason` ("reinforce_additive for nonexistent pattern_id '…': cannot reinforce a pattern that has no published article"). This entry flows through `applyGapFindingsToFs` into `summary.md` under the Refusals section so operators see it.

Test added (TDD: red first, then green): `"AC-P2-4 reinforce_additive for nonexistent pattern_id → refused (L-1 guard)"` in `skills/qa-plan-gap-miner/scripts/test/phase2Transformer.test.mjs`. Full suite: 48/48 green.

### L-2 resolved — option (a): edit agent files

AC-AGENT-4 reads: "No string from `forbidden-tokens.txt` appears in either copy of `qa-gap-analyzer.agent.md` (case-insensitive grep)." This is a literal substring check; the reviewer is correct that `applies_to_scen**arios**` (ending in `ios`) violates it. Verdict-reversal (option b) would require a spec amendment to AC-AGENT-4, which is out of scope for this item.

Fix: replaced `applies_to_scenarios, applies_to_keywords` with `` `applies_to_*` fields (the two scenario/keyword targeting fields) `` on lines 30 and 64 of both `.github/agents/qa-gap-analyzer.agent.md` and `.claude/agents/qa-gap-analyzer.agent.md`. The LLM's instructional surface is preserved: the agent still understands it must trigger `reinforce_mutating` for the scenario/keyword targeting fields, and ADR-0004 (referenced in the same sentence) is the authoritative field-name source. `diff -q` on both copies confirms they are byte-identical.

Commit: `cf48152` — `fix(qa-plan-gap-miner): gate reinforce_additive on existing pattern + L-2 resolution (item 003)`

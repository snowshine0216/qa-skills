# Item 005 plan — Post-5b reconciliation + `xf_audit_feedback.jsonl` + QPO forbidden-tokens guard

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the XF closed-loop by reconciling Phase 5b's deletions of `[XF-…]`-tagged scenarios against `xf_audit.json`, emitting `xf_audit_feedback.jsonl` for chronic-dissent aggregation, populating `xf_audit_summary.overridden_by_review`, and shipping a green-from-day-1 QPO forbidden-tokens guard mirroring item 003's pattern.

**Architecture:** Item 005 adds two new pure-/thin-IO modules under `skills/qa-plan-orchestrator/scripts/lib/` (`xfReconciliation.mjs`, `runPhase5bReconciliation.mjs`); extends item 004's `summarizeAudit` signature with an optional `overriddenByReview` option; extends item 003's `forbiddenTokenScanner.mjs` with a `\b<token>\b` whole-word sigil so QPO's pre-existing `scenarios` substring noise stops false-firing; rephrases the 6 `Personal View` + 1 `dossier` substring hits in `phaseDescriptions/phase4a.mjs` so the new QPO guard ships green; and wires the reconciliation into `postValidatePhase5b` as a non-fatal `try/catch` step.

**Tech Stack:** Node 22+, ESM, vitest, `node:fs/promises`, `node:path`. Zero new top-level dependencies (AC-X-1).

---

## 0. Decisions resolved upfront (7 OQs)

The 005 spec offers seven open questions with recommendations. This plan adopts all seven recommendations:

- **OQ-1 (Phase 5b agent doesn't emit `removed_xf_injections`):** Confirmed by repo grep — `grep -rn "removed_xf_injections" .` returns one hit, the source spec §6.5 itself. **Decision:** ship Stage A with the `"no reason given"` fallback (AC-REC-5(ii)) AND the optional forward-compat parser `parseRemovedInjectionsHints` (AC-REC-9). The parser is minimal — pure regex over a markdown section heading + bullets — so adding it is cheap and unblocks the Stage B follow-up that teaches Phase 5b's agent prompt template (`phaseDescriptions/phase5b.mjs`) to emit the structured block. **Do not** implement the alternative heuristic-scrape of `checkpoint_delta_<feature>.md`.
- **OQ-2 (76 pre-existing forbidden-tokens violations in QPO `scripts/lib/`):** Confirmed. Resolution order is the recommendation: (1) upgrade scanner with `\b<token>\b` sigil (Task 1), (2) update both `forbidden-tokens.txt` files to use `\bios\b` and add the convention comment (Task 2), (3) rephrase the 6 `personal view` + 1 `dossier` hits in `phaseDescriptions/phase4a.mjs` (Task 3), (4) commit the QPO `noFeatureCoupling.test.mjs` guard test (Task 14). **Do not** scope-out the affected `phaseDescriptions/*.mjs` files via exclusion list (that defeats the §9 invariant).
- **OQ-3 (`summarizeAudit` extension — option (a) vs (b)):** **Option (b)** — extend the signature with an optional `overriddenByReview` in `options`, default `0`. Single-line change inside `summarizeAudit` body; preserves item 004 callers verbatim; the reconciliation pass becomes the only new callsite that passes the real count.
- **OQ-4 (reconciliation insertion point inside `postValidatePhase5b`):** **Option (i) — after `requestFulfillment` check (line 1058), before the `state.task.current_phase = 'phase_5b_checkpoint_refactor'` assignment (line 1061).** The reconciliation receives `state` + the already-resolved `draftPath` + `featureId` + `runDir` and may overwrite `state.task.latest_draft_path` before `updateLatestDraftMetadata(state.task, draftPath, 'phase5b')` at line 1063 runs. To keep the no-override case byte-identical with item 004, the reconciliation's no-op path returns BEFORE touching `state.task.latest_draft_path`; only when overrides exist does the reconciliation reset `latest_draft_path` to the new `_reconciled.md` sibling AND `updateLatestDraftMetadata` is invoked (or bypassed) appropriately. See Task 16 for the precise `try/catch` shape.
- **OQ-5 (reconciled-draft sibling vs overwrite):** **Sibling** — write to `<runDir>/drafts/qa_plan_phase5b_r<N>_reconciled.md`. Cheap, preserves the pre-reconciliation snapshot for debugging, and the `_reconciled.md` suffix is a clear signal to operators.
- **OQ-6 (cross-cut AC bullet reconciliation):** **Defer to Stage B.** Per AC-REC-4 second bullet, cross-cut-AC patterns are NOT flipped to `OVERRIDDEN_BY_REVIEW` based on tag count alone in item 005. Document the deferral in §5 of the spec; no code changes needed beyond honoring the AC-REC-4 cross-cut clause.
- **OQ-7 (jsonl dedup semantics):** Keep AC-FEEDBACK-3's per-`pattern_id` dedup discipline. The dedup intentionally suppresses re-emission when the operator re-runs Phase 5b after editing; if a later Phase 4.5 re-run flips a previously-overridden pattern back to APPLIED with surviving scenarios, the dedup correctly avoids a duplicate row.

**Decision on item 003 workaround cleanup:** **Scope-out.** A grep of `skills/qa-plan-gap-miner/scripts/lib/` finds zero occurrences of `scenarios`, `personal view`, `dossier`, or `ios` (whole word) as of the post-item-004 baseline. Item 003 was authored greenfield-clean against the substring scanner — there are no abbreviations or paraphrases to undo. Adopting the scanner upgrade in Task 1 therefore costs gap-miner nothing; AC-T-15's regression test confirms substring matching still works.

**Decision on `phaseDescriptions/phase4a.mjs` rephrase strategy:** **Genericize the prompt strings in place** (do NOT relocate the prompt to a sibling file). The 6 `personal view` hits + 1 `dossier` hit live inside a single long template literal that drives Phase 4a's prompt; the lines describe **example** fixture types and **example** subsection headings, not feature-specific commitments. Replacing "Personal View" with "saved-object view" and "dossiers" with "saved data objects" preserves the prompt's pedagogical intent while removing domain-coupled language. The agent already infers the actual feature's vocabulary from `confluence_design_*.md` / `jira_issue_*.md`, so generic guidance is fine. The byte-identical snapshot test in `scripts/test/phaseDescriptions.byteIdentical.test.mjs` (mentioned in the file header) MUST be regenerated as part of this change — the regenerated snapshot is the new baseline.

---

## 1. Pre-implementation reads

The impl agent must read these before touching code. Each line gives the path + the WHY.

- `docs/2026-05-21-xf-augmentation/items/005-spec.md` — your contract (59 ACs).
- `docs/2026-05-21-xf-augmentation/items/004-plan.md` §"Files in scope" + §"AC coverage matrix" — for the item 004 surface this item extends.
- `docs/2026-05-21-xf-augmentation/items/003-plan.md` Task 2.1 + 2.7 — the green-from-day-1 forbidden-tokens guard pattern this item mirrors.
- `docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md` §6.5 + §6.7 + §6.8 + §5.5 + §9 — authority.
- `docs/adr/0004-xf-article-lifecycle-and-dissent-feedback.md` — authority.
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:1020-1068` — `postValidatePhase5b` hook point (Task 16).
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:1300-1311` — local `resolveDraftPath` helper (non-exported; reconciliation receives draftPath as a param).
- `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs:122-138` — `summarizeAudit` signature to extend (Task 11); `:14` re-exports; `:149-163` `applyXfAudit` for the idempotent re-render (Task 12 leverages this).
- `skills/qa-plan-orchestrator/scripts/lib/renderXfAuditTable.mjs:1-37` — full file; extend with the `### Overridden by review` section + counter clause (Task 8).
- `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs:20-130` — thin-IO orchestrator pattern that `runPhase5bReconciliation.mjs` mirrors structurally.
- `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs:13-31` — `isXfAuditEnabled` / `isXfAuditDisabledByCli` gates.
- `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs` — `loadState`, `saveState`, `updateLatestDraftMetadata` (line 343).
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs:40-54` — the 5 `Personal View(s)` + 1 `Personal View` (line 54) + 1 `dossiers` (line 40) occurrences to rephrase.
- `skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs` — the snapshot test that the rephrase regenerates.
- `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs:1-47` — full file; extend with `\b<token>\b` parsing (Task 1).
- `skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt:1-9` — full file; update `ios` → `\bios\b` + header comment (Task 2).
- `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.test.mjs:1-24` — the QPO mirror's structural twin (Task 14).
- `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs:1-53` — append the whole-word regression case (Task 15).
- `CLAUDE.md` — FP, immutability, < 200 LOC soft target, no-new-top-level-deps, TDD rules.

---

## 2. File structure (what this item creates / modifies)

**Created (new files under QPO):**

```
skills/qa-plan-orchestrator/scripts/lib/
├── xfReconciliation.mjs                                      # Pure planner. AC-REC-1..11. ≤ 180 LOC.
└── runPhase5bReconciliation.mjs                              # Thin I/O orchestrator. AC-WIRE-1. ≤ 120 LOC.

skills/qa-plan-orchestrator/scripts/test/
├── xfReconciliation.tagCount.test.mjs                        # AC-T-1
├── xfReconciliation.flip.test.mjs                            # AC-T-2
├── xfReconciliation.reviewerNote.test.mjs                    # AC-T-3
├── parseRemovedInjectionsHints.test.mjs                      # AC-T-4
├── xfReconciliation.idempotent.test.mjs                      # AC-T-5
├── xfReconciliation.empty.test.mjs                           # AC-T-6
├── xfAuditTransformer.overridden.test.mjs                    # AC-T-7
├── xfAuditFeedbackEmitter.test.mjs                           # AC-T-8 (uses helper inside runPhase5bReconciliation.mjs OR exported sub-helper)
├── summarizeAudit.overridden.test.mjs                        # AC-T-9
├── runPhase5bReconciliation.disabled.test.mjs                # AC-T-10
├── runPhase5bReconciliation.noAudit.test.mjs                 # AC-T-11
├── runPhase5bReconciliation.integration.test.mjs             # AC-T-12
├── noFeatureCoupling.test.mjs                                # AC-T-13 (the live guard)
├── noFeatureCoupling.guard.test.mjs                          # AC-T-14 (self-validation)
└── forbidden-tokens.txt                                      # AC-GUARD-2 — byte-identical to gap-miner's
```

**Modified (existing files):**

| Path | Change | LOC delta |
|---|---|---|
| `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs` | `\b<token>\b` whole-word sigil parsing | +12 |
| `skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt` | `ios` → `\bios\b`; header comment | +2 |
| `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs` | append one regression test | +18 |
| `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs` | `summarizeAudit` `options.overriddenByReview` | +2 |
| `skills/qa-plan-orchestrator/scripts/lib/renderXfAuditTable.mjs` | render OVERRIDDEN_BY_REVIEW section + counter clause | +18 |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` | `try/catch` reconciliation call in `postValidatePhase5b` | +8 |
| `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs` | rephrase 6× `Personal View(s)` + 1× `dossiers` | ±10 |
| `skills/qa-plan-orchestrator/scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap` (or inline `toMatchInlineSnapshot`) | regenerate snapshot after phase4a.mjs rephrase | regen |

**NOT touched:** `runPhase4_5.mjs` (per AC-SUMMARY-2 — its `summarizeAudit` callsites stay parameterless on the new option), any `skills/strategy-knowledge/` file (AC-X-6 verifiable by `git diff --stat skills/strategy-knowledge`).

---

## 3. Execution sequence overview

This sequence places the forbidden-tokens prerequisites (Tasks 1–3) ahead of the QPO guard test (Task 14), so the green-from-day-1 invariant (AC-GUARD-4) holds. Then it follows red→green TDD for the reconciliation surface (Tasks 4–13). Task 16 wires the call site. Task 17 is the full-suite verification.

| Step | What | TDD phase | Why this order |
|---|---|---|---|
| 1 | Extend `forbiddenTokenScanner.mjs` for `\b<token>\b` sigil | red→green | Prerequisite for Task 14 (guard ships green). |
| 2 | Update `forbidden-tokens.txt` (both copies) to use `\bios\b` + comment | mechanical | Activates the sigil immediately. |
| 3 | Rephrase `phaseDescriptions/phase4a.mjs` `Personal View(s)` + `dossiers` | mechanical | Removes the only remaining real violations. |
| 4 | Write failing tests for `xfReconciliation.tagCount` (AC-REC-2..3) | red | TDD red phase begins. |
| 5 | Implement `countInlineTags` + body-vs-audit split helpers | green | Smallest passing code. |
| 6 | Write failing tests for verdict-flip rule (AC-REC-4) | red | |
| 7 | Implement `reconcileXfAudit` flip logic + scenario-rewrite (AC-REC-6) | green | |
| 8 | Extend `renderXfAuditTable.mjs` for OVERRIDDEN_BY_REVIEW row + counter (AC-REC-8) | red→green | Required by the integration test (Task 13). |
| 9 | Write tests + implement `parseRemovedInjectionsHints` (AC-REC-9) | red→green | Forward-compat parser. |
| 10 | Write tests + implement reviewer-note priority resolution (AC-REC-5) | red→green | |
| 11 | Extend `summarizeAudit` `options.overriddenByReview` (AC-SUMMARY-1) | red→green | |
| 12 | Write tests + implement idempotency + empty/no-op paths (AC-REC-10..12) | red→green | |
| 13 | Write `xfAuditFeedbackEmitter` tests + implement append + dedup (AC-FEEDBACK-1..5) | red→green | |
| 14 | Land QPO `noFeatureCoupling.test.mjs` + `forbidden-tokens.txt` (AC-GUARD-1..4) | green | Passes because Tasks 1–3 cleared violations. |
| 15 | Append regression test to gap-miner `noFeatureCoupling.guard.test.mjs` (AC-T-15) | green | Verifies scanner upgrade didn't regress substring matching. |
| 16 | Write thin I/O orchestrator `runPhase5bReconciliation.mjs` + wire into `postValidatePhase5b` | red→green | Pulls all the pure pieces together. |
| 17 | Run full vitest in both QPO + gap-miner; manual regression for strategy-knowledge | verification | AC-T-16. |

Each task's per-step checklist follows below.

---

## Task 1: Extend `forbiddenTokenScanner.mjs` for `\b<token>\b` whole-word sigil

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs` (47 → ~60 LOC)
- Test: `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs` (53 → ~71 LOC, append one test case)

**Why before everything else:** The QPO guard (Task 14) MUST ship green from day 1, and 69 of the 76 pre-existing violations are `ios` inside `scenarios`. Adding `\b<token>\b` semantics is the chosen path (AC-GUARD-5). This is the prerequisite step.

**ACs:** AC-GUARD-5 (scanner extension), AC-T-15 (gap-miner regression).

- [ ] **Step 1.1: Write the failing regression test in the gap-miner guard-test file**

Open `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs`. Append after the existing `describe(...)` block (after line 53):

```javascript
describe('whole-word sigil (\\bios\\b) — AC-GUARD-5 + AC-T-15', () => {
  it('\\bios\\b does NOT match the substring inside "scenarios"', () => {
    const lib = join(dir, 'lib2')
    mkdirSync(lib)
    writeFileSync(join(lib, 'has-scenarios.mjs'), 'const scenarios = []\n')
    const tokens = join(dir, 'tokens2.txt')
    writeFileSync(tokens, '\\bios\\b\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings).toEqual([])
  })

  it('\\bios\\b matches "iOS device" (case-insensitive whole word)', () => {
    const lib = join(dir, 'lib3')
    mkdirSync(lib)
    writeFileSync(join(lib, 'has-ios.mjs'), 'const note = "iOS device"\n')
    const tokens = join(dir, 'tokens3.txt')
    writeFileSync(tokens, '\\bios\\b\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
    expect(findings[0].token).toBe('\\bios\\b')
  })

  it('\\bios\\b matches "iOS-specific" (hyphen is a word boundary)', () => {
    const lib = join(dir, 'lib4')
    mkdirSync(lib)
    writeFileSync(join(lib, 'has-ios-hyphen.mjs'), 'const x = "iOS-specific"\n')
    const tokens = join(dir, 'tokens4.txt')
    writeFileSync(tokens, '\\bios\\b\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
  })

  it('bare tokens (no sigil) continue to match as substrings', () => {
    const lib = join(dir, 'lib5')
    mkdirSync(lib)
    writeFileSync(join(lib, 'sel.mjs'), 'const SelKeyVar = 1\n')
    const tokens = join(dir, 'tokens5.txt')
    writeFileSync(tokens, 'selkey\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
    expect(findings[0].token).toBe('selkey')
  })
})
```

- [ ] **Step 1.2: Run the test — should FAIL**

```bash
cd skills/qa-plan-gap-miner && npm test -- --run noFeatureCoupling.guard
```

Expected: the first new test FAILS (current scanner uses substring matching, so `\bios\b` as a literal 7-char substring isn't found in `scenarios = []`, returning `[]` — actually that one passes by accident; but the second test FAILS because the scanner is looking for the literal 7-char string `\bios\b` inside `"iOS device"`, which isn't there). Net: 2 of 4 new tests fail.

- [ ] **Step 1.3: Extend `forbiddenTokenScanner.mjs`**

Replace the body of `scanForForbiddenTokens` and add a helper. The full updated file:

```javascript
// Pure: scan a directory recursively for any .mjs / .sh file containing a forbidden token.
// AC-GUARD-1..5. Out of scope: tests, fixtures, benchmarks, agent files, references.
// Used by both noFeatureCoupling.test.mjs (the live guard) and noFeatureCoupling.guard.test.mjs
// (which validates the guard itself fires on synthetic violations).
//
// Token semantics:
//   bare token (e.g. "selkey") → case-insensitive substring match
//   sigil token (e.g. "\bios\b") → case-insensitive whole-word match
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const isLibFile = (name) => name.endsWith('.mjs') || name.endsWith('.sh')
const SIGIL = '\\b'

function loadTokens(tokensFile) {
  if (!existsSync(tokensFile)) return []
  return readFileSync(tokensFile, 'utf8')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'))
    .map(t => t.toLowerCase())
}

function compileToken(rawToken) {
  if (rawToken.startsWith(SIGIL) && rawToken.endsWith(SIGIL) && rawToken.length > 2 * SIGIL.length) {
    const inner = rawToken.slice(SIGIL.length, rawToken.length - SIGIL.length)
    const escaped = inner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return { raw: rawToken, kind: 'word', regex: new RegExp(`\\b${escaped}\\b`, 'i') }
  }
  return { raw: rawToken, kind: 'substring' }
}

function walk(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap(name => {
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) return walk(p)
    if (isLibFile(name)) return [p]
    return []
  })
}

export function scanForForbiddenTokens(libDir, tokensFile) {
  const tokens = loadTokens(tokensFile).map(compileToken)
  if (tokens.length === 0) return []
  const files = walk(libDir)
  const findings = []
  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split('\n')
    for (let i = 0; i < lines.length; i++) {
      const lower = lines[i].toLowerCase()
      for (const tok of tokens) {
        const hit = tok.kind === 'word' ? tok.regex.test(lines[i]) : lower.includes(tok.raw)
        if (hit) findings.push({ file, line: i + 1, token: tok.raw })
      }
    }
  }
  return findings
}
```

Note: word-mode runs the regex against the original (un-lowercased) `lines[i]` because the regex is built with the `i` flag — case-insensitive. Substring mode preserves the existing lower-case `.includes` behavior unchanged.

- [ ] **Step 1.4: Run the test — should PASS**

```bash
cd skills/qa-plan-gap-miner && npm test -- --run noFeatureCoupling.guard
```

Expected: all 4 existing tests + 4 new tests pass (8/8).

- [ ] **Step 1.5: Run the full gap-miner suite — verify no regression**

```bash
cd skills/qa-plan-gap-miner && npm test
```

Expected: all tests pass, including the original `noFeatureCoupling.test.mjs` (the live guard against gap-miner's own `scripts/lib/`, which has zero violations).

- [ ] **Step 1.6: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs \
        skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs
git commit -m "$(cat <<'EOF'
feat(qa-plan-gap-miner): add \b<token>\b whole-word sigil to forbidden-tokens scanner

Allows seed-list tokens to opt into whole-word matching (e.g. \bios\b matches
"iOS" but not "scenarios"). Substring matching remains the default for bare
tokens (e.g. selkey continues to match "mySelKeyVar"). Prerequisite for item
005's QPO forbidden-tokens guard (AC-GUARD-5).
EOF
)"
```

---

## Task 2: Update both `forbidden-tokens.txt` copies to use `\bios\b`

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt`
- Create: `skills/qa-plan-orchestrator/scripts/test/forbidden-tokens.txt` (deferred to Task 14 — covered then; for this task only the gap-miner file is updated)

**ACs:** AC-GUARD-6 (`\bios\b`), AC-GUARD-8 (sigil documentation).

- [ ] **Step 2.1: Update `skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt`**

Replace the full file contents with:

```
# Seed list from source spec §9. Add tokens on PR catches. Lowercased; matched case-insensitively.
# Tokens wrapped \btoken\b match whole words only (e.g., \bios\b matches "iOS" but not "scenarios").
# Bare tokens match as substrings (e.g., selkey matches "mySelKeyVar").
personal view
dark mode
\bios\b
image
dossier
shortcut
library mobile
selkey
```

- [ ] **Step 2.2: Verify gap-miner's live guard still passes**

```bash
cd skills/qa-plan-gap-miner && npm test -- --run noFeatureCoupling.test
```

Expected: `forbidden-tokens.txt exists and contains the §9 seed list` test continues to pass — the existing regex `expect(txt).toMatch(new RegExp('^' + tok + '$', 'm'))` is checked for `'ios'` literal which is now NOT in the file, so this test WILL fail. **Update the test assertion** to expect `\bios\b` instead of `ios` for the iOS token. Open `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.test.mjs` and change line 15:

```javascript
// before:
for (const tok of ['personal view', 'dark mode', 'ios', 'image', 'dossier', 'shortcut', 'library mobile', 'selkey']) {
// after:
for (const tok of ['personal view', 'dark mode', '\\bios\\b', 'image', 'dossier', 'shortcut', 'library mobile', 'selkey']) {
```

Note: in JS source, `'\\bios\\b'` is the 7-character string `\bios\b` — matches the seed-list line literally.

- [ ] **Step 2.3: Run the gap-miner live guard test — should PASS**

```bash
cd skills/qa-plan-gap-miner && npm test -- --run noFeatureCoupling.test
```

Expected: both `it('forbidden-tokens.txt exists ...')` and `it('scripts/lib/**/*.{mjs,sh} contains zero forbidden tokens ...')` pass. The second test still passes because gap-miner's `scripts/lib/` has zero matches under either matching mode.

- [ ] **Step 2.4: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt \
        skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.test.mjs
git commit -m "$(cat <<'EOF'
feat(qa-plan-gap-miner): switch ios → \bios\b in seed list + document sigil

Pairs with the forbiddenTokenScanner.mjs sigil extension. Stops false-positive
matches inside the word "scenarios" while preserving iOS-as-a-product-name
matches. Updates the seed-list assertion to match the new lexeme.
EOF
)"
```

---

## Task 3: Rephrase `phaseDescriptions/phase4a.mjs` to eliminate `Personal View(s)` + `dossiers`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs` (regenerate snapshot)

**Why:** After Task 1+2, the 69 `scenarios` substring hits in QPO `scripts/lib/` disappear. The remaining 6 (`Personal View(s)`) + 1 (`dossiers`) are real domain-coupled language in a single prompt template, which AC-GUARD-4 row 2 requires the impl agent to fix BEFORE the QPO guard ships (Task 14).

**ACs:** AC-GUARD-4 (cleanup), AC-X-3 (no behavior regressions in Phase 4a).

- [ ] **Step 3.1: Verify the current hit locations**

```bash
grep -niE "personal view|dossier" skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs
```

Expected (line numbers may shift after this edit):
- line 40: `data (specific dashboards, dossiers, datasets, prompts, users, permission profiles,`
- line 41: `saved Personal Views or other reusable objects), enumerate them in subsections like`
- line 42: `` `### Test Dashboards`, `### Test Personal Views`, `### Test Users`, etc. Use stable ``
- line 51: `and (for Personal Views or other captured-state objects) the captured manipulations.`
- line 52: `For object types where creation is non-trivial (e.g., saving a Personal View on Strategy Web),`
- line 54: `File menu → Save as Personal View → close without saving the dashboard").`

That's 5 occurrences of `Personal View(s)` (5 distinct lines) + 1 of `dossiers` = 6 distinct hits. The scanner counts case-insensitively; spec said 7 (treating line 41 + 42 as 2 hits due to two instances on adjacent lines). Either way, all are inside one template literal.

- [ ] **Step 3.2: Rephrase the template lines**

Apply these exact edits to `phaseDescriptions/phase4a.mjs`. Each `Personal View(s)` becomes `saved-object view(s)`; each `dossiers` becomes `saved data objects`. The intent is preserved: the prompt teaches the agent that `## Pre-Requisites` can include subsections for stateful fixture types whose creation is non-trivial.

Replace (around lines 40–54) the template literal block:

```
data (specific dashboards, dossiers, datasets, prompts, users, permission profiles,
saved Personal Views or other reusable objects), enumerate them in subsections like
\`### Test Dashboards\`, \`### Test Personal Views\`, \`### Test Users\`, etc. Use stable
descriptive fixture names that scenarios will reference verbatim (e.g., \`DSH_BasicGrid\`,
\`PV_RemoveControl_Single\`, \`USR_Owner\`). Do NOT include real MicroStrategy object IDs
unless explicitly provided in the evidence — fixture creation is downstream and IDs are
assigned at creation time.

Each \`### …\` subsection of \`## Pre-Requisites\` MUST contain a markdown table (header row \`| Fixture Name | Shape Description | Purpose |\` or a fit-for-purpose variant). Bulleted fixture entries (\`- Test dashboard FX_MultiPageDashboard — …\`) are FORBIDDEN — each bullet is read as a subcategory and fails validation.

For each fixture, include in the table the fixture name, a minimal shape description,
and (for Personal Views or other captured-state objects) the captured manipulations.
For object types where creation is non-trivial (e.g., saving a Personal View on Strategy Web),
state the creation invariant inline (e.g., "enter authoring mode → make changes →
File menu → Save as Personal View → close without saving the dashboard").
```

…with this generic-language equivalent (matches must be byte-exact in the `old_string` of the Edit tool):

```
data (specific dashboards, saved data objects, datasets, prompts, users, permission profiles,
saved-object views or other reusable objects), enumerate them in subsections like
\`### Test Dashboards\`, \`### Test Saved Views\`, \`### Test Users\`, etc. Use stable
descriptive fixture names that scenarios will reference verbatim (e.g., \`DSH_BasicGrid\`,
\`SV_RemoveControl_Single\`, \`USR_Owner\`). Do NOT include real platform object IDs
unless explicitly provided in the evidence — fixture creation is downstream and IDs are
assigned at creation time.

Each \`### …\` subsection of \`## Pre-Requisites\` MUST contain a markdown table (header row \`| Fixture Name | Shape Description | Purpose |\` or a fit-for-purpose variant). Bulleted fixture entries (\`- Test dashboard FX_MultiPageDashboard — …\`) are FORBIDDEN — each bullet is read as a subcategory and fails validation.

For each fixture, include in the table the fixture name, a minimal shape description,
and (for saved-object views or other captured-state objects) the captured manipulations.
For object types where creation is non-trivial (e.g., saving a saved-object view in the authoring surface),
state the creation invariant inline (e.g., "enter authoring mode → make changes →
File menu → Save as saved-object view → close without saving the dashboard").
```

Notes:
- "Personal Views" → "saved-object views" (or "saved views" when used as a subsection name).
- "Personal View" (singular) → "saved-object view".
- "dossiers" → "saved data objects".
- "MicroStrategy object IDs" → "platform object IDs" (also a domain-leaky phrase that may be caught in a future seed-list expansion; cleaning it up here is a freebie).
- The fixture-name prefix `PV_` (Personal View) becomes `SV_` (Saved View) in the worked example. The agent is free to choose its own prefix — this is just illustrative.

- [ ] **Step 3.3: Re-run the seed-list scanner against QPO `scripts/lib/`**

```bash
node -e "
import('./skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs').then(({scanForForbiddenTokens}) => {
  const r = scanForForbiddenTokens('skills/qa-plan-orchestrator/scripts/lib',
                                   'skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt');
  console.log('findings:', r.length);
  for (const f of r.slice(0, 20)) console.log(' ', f.file + ':' + f.line + ' [' + f.token + ']');
});
"
```

Expected: `findings: 0`. If non-zero, the impl agent inspects each remaining hit and applies the same rephrasing pattern. **The guard MUST report zero hits before Task 14 lands.**

- [ ] **Step 3.4: Regenerate the byte-identical snapshot**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run phaseDescriptions.byteIdentical -u
```

The `-u` flag updates the snapshot. Inspect the diff (`git diff -- skills/qa-plan-orchestrator/scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap`) — it MUST contain only the 6 lexical substitutions described in 3.2; any other diff is a bug.

- [ ] **Step 3.5: Run the full QPO test suite — verify no regressions**

```bash
cd skills/qa-plan-orchestrator && npm test
```

Expected: all tests pass. The Phase 4a behavior validators are downstream of this prompt text and should be insensitive to the rephrasing.

- [ ] **Step 3.6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs \
        skills/qa-plan-orchestrator/scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap
git commit -m "$(cat <<'EOF'
refactor(qa-plan-orchestrator): genericize Personal View / dossier in phase4a prompt

Replaces 6 domain-coupled feature-name strings in the Phase 4a prompt template
with generic language ("saved-object view", "saved data objects"). The agent
still infers the actual feature's vocabulary from confluence_design_*.md /
jira_issue_*.md, so generic guidance loses no fidelity. Prerequisite for the
QPO forbidden-tokens guard (item 005 AC-GUARD-4 cleanup).
EOF
)"
```

---

## Task 4: TDD red — write `xfReconciliation.tagCount.test.mjs`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/xfReconciliation.tagCount.test.mjs`

**ACs:** AC-REC-2, AC-REC-3, AC-T-1.

- [ ] **Step 4.1: Write the failing test file**

```javascript
// skills/qa-plan-orchestrator/scripts/test/xfReconciliation.tagCount.test.mjs
import { describe, it, expect } from 'vitest'
import { countInlineTags } from '../lib/xfReconciliation.mjs'

describe('countInlineTags (AC-REC-2, AC-REC-3, AC-T-1)', () => {
  it('counts case-sensitive [XF-<id>] occurrences in the merged draft body', () => {
    const md = `## Section\n* P1 [XF-foo] do X\n* P2 [XF-foo] do Y\n* P1 [XF-bar] do Z\n`
    const counts = countInlineTags(md, ['foo', 'bar', 'baz'])
    expect(counts.get('foo')).toBe(2)
    expect(counts.get('bar')).toBe(1)
    expect(counts.get('baz')).toBe(0)
  })

  it('excludes occurrences inside the ## Cross-Functional Coverage Audit section', () => {
    const md = `## Section\n* P1 [XF-foo] do X\n\n## Cross-Functional Coverage Audit\n\n| [XF-foo] | reason | 1 | layer |\n`
    const counts = countInlineTags(md, ['foo'])
    expect(counts.get('foo')).toBe(1)  // only the body bullet
  })

  it('counts pattern_ids with underscores and digits', () => {
    const md = `* P1 [XF-xf_lifecycle_reentry_after_state_change] do X\n`
    const counts = countInlineTags(md, ['xf_lifecycle_reentry_after_state_change'])
    expect(counts.get('xf_lifecycle_reentry_after_state_change')).toBe(1)
  })

  it('returns 0 for pattern_ids absent from the draft', () => {
    const md = `* P1 [XF-foo] do X\n`
    const counts = countInlineTags(md, ['nope'])
    expect(counts.get('nope')).toBe(0)
  })

  it('when ## Cross-Functional Coverage Audit heading is absent, scans the whole draft', () => {
    const md = `## Section\n* P1 [XF-foo]\n* P2 [XF-foo]\n`
    const counts = countInlineTags(md, ['foo'])
    expect(counts.get('foo')).toBe(2)
  })

  it('two adversarial occurrences in the same line both count', () => {
    const md = `* P1 [XF-foo] then [XF-foo] again\n`
    const counts = countInlineTags(md, ['foo'])
    expect(counts.get('foo')).toBe(2)
  })
})
```

- [ ] **Step 4.2: Run — must FAIL with "Cannot find module"**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run xfReconciliation.tagCount
```

Expected: FAIL — `xfReconciliation.mjs` does not exist yet.

- [ ] **Step 4.3: Commit the failing test**

```bash
git add skills/qa-plan-orchestrator/scripts/test/xfReconciliation.tagCount.test.mjs
git commit -m "test(qa-plan-orchestrator): failing tests for countInlineTags (AC-REC-2..3)"
```

---

## Task 5: Implement `countInlineTags` (green for Task 4)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs`

**ACs:** AC-REC-2, AC-REC-3.

- [ ] **Step 5.1: Create the file with the minimum needed to pass Task 4 tests**

```javascript
// Pure planner for the Phase 5b reconciliation pass (AC-REC-*).
// See item 005 spec: docs/2026-05-21-xf-augmentation/items/005-spec.md
//
// Module surface (all pure, no fs, no env, no time read):
//   countInlineTags(mergedDraftMarkdown, patternIds) → Map<pattern_id, count>
//   parseRemovedInjectionsHints(checkpointDeltaMarkdown) → Array<{pattern_id, reason}>
//   reconcileXfAudit({ priorAuditJson, mergedDraftMarkdown, removedInjectionsHints, now })
//     → { reconciledAuditJson, overriddenPatterns, summaryDelta, errors }

const AUDIT_SECTION_HEADING = /^## Cross-Functional Coverage Audit\s*$/m

/**
 * AC-REC-2 + AC-REC-3: count `[XF-<pattern_id>]` occurrences in the merged draft body,
 * excluding the ## Cross-Functional Coverage Audit section (which contains audit-table
 * rows that would otherwise inflate the count).
 *
 * @param {string} mergedDraftMarkdown
 * @param {string[]} patternIds
 * @returns {Map<string, number>}
 */
export function countInlineTags(mergedDraftMarkdown, patternIds) {
  const md = String(mergedDraftMarkdown || '')
  const match = AUDIT_SECTION_HEADING.exec(md)
  const body = match ? md.slice(0, match.index) : md
  const out = new Map()
  for (const pid of patternIds) {
    const needle = `[XF-${pid}]`
    let count = 0
    let from = 0
    while (true) {
      const idx = body.indexOf(needle, from)
      if (idx === -1) break
      count++
      from = idx + needle.length
    }
    out.set(pid, count)
  }
  return out
}
```

- [ ] **Step 5.2: Run — must PASS**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run xfReconciliation.tagCount
```

Expected: 6/6 tests pass.

- [ ] **Step 5.3: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs
git commit -m "feat(qa-plan-orchestrator): countInlineTags pure helper (AC-REC-2..3)"
```

---

## Task 6: TDD red — write `xfReconciliation.flip.test.mjs`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/xfReconciliation.flip.test.mjs`

**ACs:** AC-REC-4 (verdict-flip rule), AC-REC-6 (per-scenario rewrite when partial removal), AC-T-2.

- [ ] **Step 6.1: Write the failing test**

```javascript
// skills/qa-plan-orchestrator/scripts/test/xfReconciliation.flip.test.mjs
import { describe, it, expect } from 'vitest'
import { reconcileXfAudit } from '../lib/xfReconciliation.mjs'

const priorAudit = () => ({
  schema_version: 1,
  feature_key: 'TEST-1',
  reservoir_size: 5,
  verdicts: [
    // 0: APPLIED with regular target, all tags removed → should flip
    { pattern_id: 'all_removed', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [{ title: '[XF-all_removed] removed1' }, { title: '[XF-all_removed] removed2' }] },
    // 1: APPLIED with regular target, partial removal (1 of 2 tags survive) → stays APPLIED with rewritten scenarios
    { pattern_id: 'partial', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [{ title: '[XF-partial] survives' }, { title: '[XF-partial] gone' }] },
    // 2: APPLIED cross-cut, 0 tags but excluded from flip per AC-REC-4
    { pattern_id: 'crosscut', verdict: 'APPLIED', target_category: 'cross-cut AC', reasoning: ['r'],
      cross_cut_attachments: [{ scenario_match_pattern: 'foo', anchor_target: 'xf-crosscut' }],
      scenarios: [] },
    // 3: ALREADY_COVERED → untouched
    { pattern_id: 'ac', verdict: 'ALREADY_COVERED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [], already_covered_at: 'section X' },
    // 4: SKIPPED → untouched
    { pattern_id: 'sk', verdict: 'SKIPPED', target_category: 'Functional', reasoning: ['r'],
      reason: 'out-of-scope per draft', scenarios: [] },
  ],
})

const mergedDraft = `
## Functional
* P1 [XF-partial] survives — keep me
`

describe('reconcileXfAudit verdict-flip (AC-REC-4, AC-REC-6, AC-T-2)', () => {
  it('flips an APPLIED non-cross-cut pattern with zero surviving tags to OVERRIDDEN_BY_REVIEW', () => {
    const out = reconcileXfAudit({ priorAuditJson: priorAudit(), mergedDraftMarkdown: mergedDraft,
                                   removedInjectionsHints: [], now: new Date(0) })
    const flipped = out.reconciledAuditJson.verdicts.find(v => v.pattern_id === 'all_removed')
    expect(flipped.verdict).toBe('OVERRIDDEN_BY_REVIEW')
    expect(flipped.scenarios).toEqual([])
    expect(out.overriddenPatterns.map(p => p.pattern_id)).toEqual(['all_removed'])
    expect(out.overriddenPatterns[0]).toMatchObject({
      pattern_id: 'all_removed',
      original_verdict: 'APPLIED',
      post_review_verdict: 'OVERRIDDEN_BY_REVIEW',
      reviewer_note: 'no reason given',
    })
  })

  it('preserves cross-cut APPLIED verdicts even when 0 tags survive (AC-REC-4 cross-cut clause)', () => {
    const out = reconcileXfAudit({ priorAuditJson: priorAudit(), mergedDraftMarkdown: mergedDraft,
                                   removedInjectionsHints: [], now: new Date(0) })
    const cc = out.reconciledAuditJson.verdicts.find(v => v.pattern_id === 'crosscut')
    expect(cc.verdict).toBe('APPLIED')
  })

  it('rewrites the scenarios array on a partially-removed APPLIED verdict (AC-REC-6)', () => {
    const out = reconcileXfAudit({ priorAuditJson: priorAudit(), mergedDraftMarkdown: mergedDraft,
                                   removedInjectionsHints: [], now: new Date(0) })
    const partial = out.reconciledAuditJson.verdicts.find(v => v.pattern_id === 'partial')
    expect(partial.verdict).toBe('APPLIED')
    expect(partial.scenarios.map(s => s.title)).toEqual(['[XF-partial] survives'])
  })

  it('preserves ALREADY_COVERED and SKIPPED verdicts verbatim', () => {
    const out = reconcileXfAudit({ priorAuditJson: priorAudit(), mergedDraftMarkdown: mergedDraft,
                                   removedInjectionsHints: [], now: new Date(0) })
    const ac = out.reconciledAuditJson.verdicts.find(v => v.pattern_id === 'ac')
    const sk = out.reconciledAuditJson.verdicts.find(v => v.pattern_id === 'sk')
    expect(ac.verdict).toBe('ALREADY_COVERED')
    expect(sk.verdict).toBe('SKIPPED')
  })

  it('does not mutate the input priorAuditJson (AC-X-2 immutability)', () => {
    const input = priorAudit()
    const before = JSON.stringify(input)
    reconcileXfAudit({ priorAuditJson: input, mergedDraftMarkdown: mergedDraft,
                       removedInjectionsHints: [], now: new Date(0) })
    expect(JSON.stringify(input)).toBe(before)
  })

  it('summaryDelta.overridden_by_review reflects the override count', () => {
    const out = reconcileXfAudit({ priorAuditJson: priorAudit(), mergedDraftMarkdown: mergedDraft,
                                   removedInjectionsHints: [], now: new Date(0) })
    expect(out.summaryDelta).toEqual({ overridden_by_review: 1 })
  })
})
```

- [ ] **Step 6.2: Run — must FAIL** (with "reconcileXfAudit is not a function")

```bash
cd skills/qa-plan-orchestrator && npm test -- --run xfReconciliation.flip
```

- [ ] **Step 6.3: Commit the failing test**

```bash
git add skills/qa-plan-orchestrator/scripts/test/xfReconciliation.flip.test.mjs
git commit -m "test(qa-plan-orchestrator): failing tests for reconcileXfAudit flip rule (AC-REC-4..6)"
```

---

## Task 7: Implement `reconcileXfAudit` flip logic

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs`

**ACs:** AC-REC-1, AC-REC-4, AC-REC-5(ii), AC-REC-6, AC-REC-11.

- [ ] **Step 7.1: Append `reconcileXfAudit` to `xfReconciliation.mjs`**

```javascript
const SECTION_HEADING_SPLIT = /^## Cross-Functional Coverage Audit\s*$/m

/**
 * AC-REC-1, AC-REC-4..6, AC-REC-10..11: pure planner. No fs, no env, no time read
 * (the `now` parameter is accepted for caller convention but not used in output JSON).
 *
 * @param {object} args
 * @param {object} args.priorAuditJson
 * @param {string} args.mergedDraftMarkdown
 * @param {Array<{pattern_id: string, reason: string|null}>} [args.removedInjectionsHints]
 * @param {Date} [args.now]
 * @returns {{
 *   reconciledAuditJson: object,
 *   overriddenPatterns: Array<{pattern_id: string, original_verdict: string, post_review_verdict: string, reviewer_note: string}>,
 *   summaryDelta: { overridden_by_review: number },
 *   errors: string[]
 * }}
 */
export function reconcileXfAudit({ priorAuditJson, mergedDraftMarkdown, removedInjectionsHints, now }) {
  const hints = Array.isArray(removedInjectionsHints) ? removedInjectionsHints : []
  if (!priorAuditJson || !Array.isArray(priorAuditJson.verdicts) || priorAuditJson.verdicts.length === 0) {
    // AC-REC-11: no-op on empty audit
    return {
      reconciledAuditJson: priorAuditJson || { schema_version: 1, verdicts: [] },
      overriddenPatterns: [],
      summaryDelta: { overridden_by_review: 0 },
      errors: [],
    }
  }

  // Split body vs. audit-section for both tag-count + scenario survival checks.
  const match = SECTION_HEADING_SPLIT.exec(mergedDraftMarkdown)
  const body = match ? mergedDraftMarkdown.slice(0, match.index) : mergedDraftMarkdown

  const reservoirPatternIds = priorAuditJson.verdicts.map(v => v.pattern_id)
  const tagCounts = countInlineTags(mergedDraftMarkdown, reservoirPatternIds)
  const hintByPid = new Map(hints.map(h => [h.pattern_id, h]))

  const overriddenPatterns = []
  const reconciledVerdicts = priorAuditJson.verdicts.map(v => reconcileOne(v, tagCounts.get(v.pattern_id) || 0, body, hintByPid, overriddenPatterns))

  return {
    reconciledAuditJson: { ...priorAuditJson, verdicts: reconciledVerdicts },
    overriddenPatterns,
    summaryDelta: { overridden_by_review: overriddenPatterns.length },
    errors: [],
  }
}

function reconcileOne(verdict, tagCount, body, hintByPid, overriddenAccumulator) {
  if (verdict.verdict !== 'APPLIED') {
    // ALREADY_COVERED, SKIPPED → preserve verbatim (AC-REC-4 third bullet).
    return verdict
  }
  if (verdict.target_category === 'cross-cut AC') {
    // AC-REC-4 second bullet: cross-cut patterns do not flip on tag count.
    return verdict
  }
  if (tagCount === 0) {
    // Flip to OVERRIDDEN_BY_REVIEW (AC-REC-4 first bullet).
    const reviewerNote = resolveReviewerNote(hintByPid.get(verdict.pattern_id))
    const flipped = {
      ...verdict,
      verdict: 'OVERRIDDEN_BY_REVIEW',
      reason: reviewerNote,
      scenarios: [],
    }
    overriddenAccumulator.push({
      pattern_id: verdict.pattern_id,
      original_verdict: 'APPLIED',
      post_review_verdict: 'OVERRIDDEN_BY_REVIEW',
      reviewer_note: reviewerNote,
    })
    return flipped
  }
  // AC-REC-6: partial removal — rewrite scenarios array to only those whose title appears in body.
  const surviving = (verdict.scenarios || []).filter(s => body.includes(String(s.title || '')))
  if (surviving.length === (verdict.scenarios || []).length) return verdict
  return { ...verdict, scenarios: surviving }
}

function resolveReviewerNote(hint) {
  if (hint && typeof hint.reason === 'string' && hint.reason.trim().length > 0) {
    return hint.reason
  }
  return 'no reason given'
}
```

- [ ] **Step 7.2: Run — must PASS**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run xfReconciliation
```

Expected: `tagCount` (6 tests) + `flip` (6 tests) = 12/12 pass.

- [ ] **Step 7.3: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs
git commit -m "feat(qa-plan-orchestrator): reconcileXfAudit flip + scenario rewrite (AC-REC-1,4..6,11)"
```

---

## Task 8: Extend `renderXfAuditTable.mjs` for `OVERRIDDEN_BY_REVIEW` section + counter

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/renderXfAuditTable.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.overridden.test.mjs`

**ACs:** AC-REC-8, AC-T-7.

- [ ] **Step 8.1: Write the failing test**

```javascript
// skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.overridden.test.mjs
import { describe, it, expect } from 'vitest'
import { renderAuditTable } from '../lib/xfAuditTransformer.mjs'

const reservoir = [
  { pattern_id: 'a', status: 'published' },
  { pattern_id: 'b', status: 'published' },
  { pattern_id: 'c', status: 'published' },
]

describe('renderAuditTable OVERRIDDEN_BY_REVIEW row (AC-REC-8, AC-T-7)', () => {
  it('renders the ### Overridden by review section between Already covered and Skipped', () => {
    const verdicts = [
      { pattern_id: 'a', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r1'], scenarios: [{ title: 't' }] },
      { pattern_id: 'b', verdict: 'ALREADY_COVERED', target_category: 'Functional', already_covered_at: 'sec X' },
      { pattern_id: 'c', verdict: 'OVERRIDDEN_BY_REVIEW', target_category: 'Functional', reason: 'reviewer note here', scenarios: [] },
    ]
    const md = renderAuditTable(verdicts, reservoir, { drift: 0 })
    expect(md).toMatch(/### Applied/)
    expect(md).toMatch(/### Already covered/)
    expect(md).toMatch(/### Overridden by review \(5b removed the injected scenarios\)/)
    expect(md.indexOf('### Already covered')).toBeLessThan(md.indexOf('### Overridden by review'))
    // No Skipped section since no SKIPPED verdict
  })

  it('counter clause includes "overridden by review" when N > 0', () => {
    const verdicts = [
      { pattern_id: 'a', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r1'], scenarios: [] },
      { pattern_id: 'b', verdict: 'OVERRIDDEN_BY_REVIEW', target_category: 'Functional', reason: 'rn', scenarios: [] },
    ]
    const md = renderAuditTable(verdicts, reservoir.slice(0, 2), {})
    expect(md).toMatch(/1 applied, 0 already covered, 1 overridden by review, 0 skipped\./)
  })

  it('counter clause omits "overridden by review" when N === 0 (item 004 backward-compat)', () => {
    const verdicts = [
      { pattern_id: 'a', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r1'], scenarios: [] },
      { pattern_id: 'b', verdict: 'SKIPPED', target_category: 'Functional', reason: 'out-of-scope per draft' },
    ]
    const md = renderAuditTable(verdicts, reservoir.slice(0, 2), {})
    expect(md).toMatch(/1 applied, 0 already covered, 1 skipped\./)
    expect(md).not.toMatch(/overridden by review/)
  })

  it('renders the row table with Pattern | Original verdict | Reviewer note columns', () => {
    const verdicts = [
      { pattern_id: 'foo', verdict: 'OVERRIDDEN_BY_REVIEW', target_category: 'Functional', reason: 'a reason', scenarios: [] },
    ]
    const md = renderAuditTable(verdicts, [{ pattern_id: 'foo' }], {})
    expect(md).toMatch(/\| Pattern \| Original verdict \| Reviewer note \|/)
    expect(md).toMatch(/\| <a id="xf-foo"><\/a>\[XF-foo\] \| APPLIED \| a reason \|/)
  })
})
```

- [ ] **Step 8.2: Run — must FAIL**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run xfAuditTransformer.overridden
```

Expected: assertions for `### Overridden by review`, the counter clause, and the column header all fail.

- [ ] **Step 8.3: Update `renderXfAuditTable.mjs`**

Replace the file with this extended version (changes: split `overridden` from the un-grouped iteration, render the new section, update the summary line). The full updated body:

```javascript
// Extracted from xfAuditTransformer.mjs when it exceeded 200 LOC.
// Pure: renders the ## Cross-Functional Coverage Audit markdown section. No fs, no LLM.
// Item 005 (AC-REC-8): adds the ### Overridden by review section when N > 0.

/**
 * AC-TRANSFORM-9, AC-TRANSFORM-10, AC-TRANSFORM-12, AC-DRIFT-2, AC-REC-8:
 * Render the ## Cross-Functional Coverage Audit section.
 *
 * @param {object[]} verdicts
 * @param {object[]} reservoir
 * @param {{drift?: number}} options
 * @returns {string}
 */
export function renderAuditTable(verdicts, reservoir, options = {}) {
  if (!verdicts || verdicts.length === 0) {
    return '## Cross-Functional Coverage Audit\n\nPatterns evaluated: 0'
  }
  const drift = Number(options.drift || 0)
  const hasDraftStatus = (reservoir || []).some(r => r && r.status === 'draft')
  const draftCount = (reservoir || []).filter(r => r && r.status === 'draft').length

  const applied = verdicts.filter(v => v.verdict === 'APPLIED')
  const alreadyCovered = verdicts.filter(v => v.verdict === 'ALREADY_COVERED')
  const overridden = verdicts.filter(v => v.verdict === 'OVERRIDDEN_BY_REVIEW')
  const skipped = verdicts.filter(v => v.verdict === 'SKIPPED')

  const header = '## Cross-Functional Coverage Audit\n\n'
  const summaryLine = overridden.length > 0
    ? `The orchestrator evaluated ${reservoir.length} patterns from the cross-functional reservoir against this feature. ${applied.length} applied, ${alreadyCovered.length} already covered, ${overridden.length} overridden by review, ${skipped.length} skipped.\n\n`
    : `The orchestrator evaluated ${reservoir.length} patterns from the cross-functional reservoir against this feature. ${applied.length} applied, ${alreadyCovered.length} already covered, ${skipped.length} skipped.\n\n`
  const driftHint = drift > 0 ? `> **Hint for Phase 5a reviewer:** ${drift} verdict(s) flipped since the previous run; investigate before approving.\n\n` : ''
  const draftWarn = hasDraftStatus ? `> **NOTE (Stage A):** This audit included ${draftCount} draft-status articles. Promote them via human review before relying on the audit in production.\n\n` : ''

  const appliedTable = applied.length === 0 ? '' : `### Applied ([XF] tags injected)\n| Pattern | Reason it applies | Scenarios added | Target section |\n| --- | --- | --- | --- |\n${applied.map(v => `| <a id="xf-${v.pattern_id}"></a>[XF-${v.pattern_id}] | ${(v.reasoning || [])[0] || ''} | ${(v.scenarios || []).length} | ${v.target_category} |`).join('\n')}\n\n`

  const coveredTable = alreadyCovered.length === 0 ? '' : `### Already covered (audit-trail only)\n| Pattern | Where the draft already covered it |\n| --- | --- |\n${alreadyCovered.map(v => `| <a id="xf-${v.pattern_id}"></a>[XF-${v.pattern_id}] | ${v.already_covered_at || ''} |`).join('\n')}\n\n`

  const overriddenTable = overridden.length === 0 ? '' : `### Overridden by review (5b removed the injected scenarios)\n| Pattern | Original verdict | Reviewer note |\n| --- | --- | --- |\n${overridden.map(v => `| <a id="xf-${v.pattern_id}"></a>[XF-${v.pattern_id}] | APPLIED | ${v.reason || ''} |`).join('\n')}\n\n`

  const skippedTable = skipped.length === 0 ? '' : `### Skipped (with reason)\n| Pattern | Skip reason |\n| --- | --- |\n${skipped.map(v => `| <a id="xf-${v.pattern_id}"></a>[XF-${v.pattern_id}] | ${v.reason || ''} |`).join('\n')}\n`

  return `${header}${summaryLine}${draftWarn}${driftHint}${appliedTable}${coveredTable}${overriddenTable}${skippedTable}`
}
```

- [ ] **Step 8.4: Run — must PASS**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run xfAuditTransformer.overridden
```

Expected: 4/4 pass.

- [ ] **Step 8.5: Run the full xfAuditTransformer suite — verify no item 004 regression**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run xfAuditTransformer
```

Expected: all item 004 tests still pass (the OVERRIDDEN_BY_REVIEW changes are no-ops when `overridden.length === 0`).

- [ ] **Step 8.6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/renderXfAuditTable.mjs \
        skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.overridden.test.mjs
git commit -m "feat(qa-plan-orchestrator): renderAuditTable OVERRIDDEN_BY_REVIEW row + counter (AC-REC-8)"
```

---

## Task 9: Implement `parseRemovedInjectionsHints` (forward-compat parser)

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/parseRemovedInjectionsHints.test.mjs`

**ACs:** AC-REC-9, AC-T-4. Keep this minimal per the spec's "optional, defensive" framing.

- [ ] **Step 9.1: Write the failing tests**

```javascript
// skills/qa-plan-orchestrator/scripts/test/parseRemovedInjectionsHints.test.mjs
import { describe, it, expect } from 'vitest'
import { parseRemovedInjectionsHints } from '../lib/xfReconciliation.mjs'

describe('parseRemovedInjectionsHints (AC-REC-9, AC-T-4)', () => {
  it('returns [] when the section is absent', () => {
    expect(parseRemovedInjectionsHints('# Just some markdown\n\nNothing special.')).toEqual([])
  })

  it('returns [] for null/undefined/empty input', () => {
    expect(parseRemovedInjectionsHints(null)).toEqual([])
    expect(parseRemovedInjectionsHints(undefined)).toEqual([])
    expect(parseRemovedInjectionsHints('')).toEqual([])
  })

  it('parses a ## Removed XF Injections section with three bullets', () => {
    const md = `
## Final Disposition
- accept

## Removed XF Injections
- [XF-foo] — reason A
- [XF-bar]: reason B
- [XF-baz_qux_1] - reason C
`
    const out = parseRemovedInjectionsHints(md)
    expect(out).toEqual([
      { pattern_id: 'foo', reason: 'reason A' },
      { pattern_id: 'bar', reason: 'reason B' },
      { pattern_id: 'baz_qux_1', reason: 'reason C' },
    ])
  })

  it('parses ### heading level too', () => {
    const md = `### Removed XF Injections\n- [XF-foo] — r1\n`
    const out = parseRemovedInjectionsHints(md)
    expect(out).toEqual([{ pattern_id: 'foo', reason: 'r1' }])
  })

  it('bullet without a trailing reason yields reason: null', () => {
    const md = `## Removed XF Injections\n- [XF-foo]\n- [XF-bar]   \n`
    const out = parseRemovedInjectionsHints(md)
    expect(out).toEqual([
      { pattern_id: 'foo', reason: null },
      { pattern_id: 'bar', reason: null },
    ])
  })

  it('stops at the next same-or-higher-level heading', () => {
    const md = `## Removed XF Injections\n- [XF-foo] — r1\n\n## Other\n- [XF-bar] — should not parse\n`
    const out = parseRemovedInjectionsHints(md)
    expect(out).toEqual([{ pattern_id: 'foo', reason: 'r1' }])
  })

  it('ignores non-bullet lines inside the section', () => {
    const md = `## Removed XF Injections\nSome prose.\n- [XF-foo] — r1\n`
    expect(parseRemovedInjectionsHints(md)).toEqual([{ pattern_id: 'foo', reason: 'r1' }])
  })
})
```

- [ ] **Step 9.2: Run — must FAIL**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run parseRemovedInjectionsHints
```

- [ ] **Step 9.3: Append `parseRemovedInjectionsHints` to `xfReconciliation.mjs`**

Append at the bottom of the module:

```javascript
const HINT_HEADING_RE = /^#{2,3}\s+Removed XF Injections\s*$/m
const HINT_BULLET_RE = /^[-*]\s+\[XF-([a-z0-9_]+)\](?:\s*[—:\-]\s*(.+?))?\s*$/

/**
 * AC-REC-9: parse `## Removed XF Injections` (or `### …`) bullets out of the
 * Phase 5b checkpoint-delta markdown. Returns Array<{pattern_id, reason}>. The
 * caller (runPhase5bReconciliation.mjs) reads the file from disk; this helper
 * is pure (string in, array out).
 *
 * @param {string|null|undefined} checkpointDeltaMarkdown
 * @returns {Array<{pattern_id: string, reason: string|null}>}
 */
export function parseRemovedInjectionsHints(checkpointDeltaMarkdown) {
  const md = String(checkpointDeltaMarkdown || '')
  if (md.length === 0) return []
  const start = HINT_HEADING_RE.exec(md)
  if (!start) return []
  const startLevel = (start[0].match(/^#+/) || [''])[0].length
  const afterStart = md.slice(start.index + start[0].length)
  const stop = new RegExp(`^#{1,${startLevel}}\\s+\\S`, 'm').exec(afterStart)
  const section = stop ? afterStart.slice(0, stop.index) : afterStart
  const out = []
  for (const line of section.split('\n')) {
    const m = HINT_BULLET_RE.exec(line)
    if (!m) continue
    const reason = (m[2] && m[2].trim().length > 0) ? m[2].trim() : null
    out.push({ pattern_id: m[1], reason })
  }
  return out
}
```

- [ ] **Step 9.4: Run — must PASS**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run parseRemovedInjectionsHints
```

Expected: 7/7 pass.

- [ ] **Step 9.5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs \
        skills/qa-plan-orchestrator/scripts/test/parseRemovedInjectionsHints.test.mjs
git commit -m "feat(qa-plan-orchestrator): parseRemovedInjectionsHints forward-compat parser (AC-REC-9)"
```

---

## Task 10: Reviewer-note priority tests

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/xfReconciliation.reviewerNote.test.mjs`

**ACs:** AC-REC-5, AC-T-3.

- [ ] **Step 10.1: Write the test**

```javascript
// skills/qa-plan-orchestrator/scripts/test/xfReconciliation.reviewerNote.test.mjs
import { describe, it, expect } from 'vitest'
import { reconcileXfAudit } from '../lib/xfReconciliation.mjs'

const flippablePrior = () => ({
  schema_version: 1,
  feature_key: 'T-1',
  reservoir_size: 1,
  verdicts: [
    { pattern_id: 'foo', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [{ title: '[XF-foo] thing' }] },
  ],
})

const draftWithoutTag = ''

describe('reviewer-note priority (AC-REC-5, AC-T-3)', () => {
  it('uses the hint reason when present and non-empty', () => {
    const out = reconcileXfAudit({
      priorAuditJson: flippablePrior(),
      mergedDraftMarkdown: draftWithoutTag,
      removedInjectionsHints: [{ pattern_id: 'foo', reason: 'feature has no shortcut surface' }],
      now: new Date(0),
    })
    expect(out.overriddenPatterns[0].reviewer_note).toBe('feature has no shortcut surface')
  })

  it('falls back to "no reason given" when hints is empty', () => {
    const out = reconcileXfAudit({
      priorAuditJson: flippablePrior(),
      mergedDraftMarkdown: draftWithoutTag,
      removedInjectionsHints: [],
      now: new Date(0),
    })
    expect(out.overriddenPatterns[0].reviewer_note).toBe('no reason given')
  })

  it('falls back to "no reason given" when hint reason is null/empty', () => {
    const out1 = reconcileXfAudit({
      priorAuditJson: flippablePrior(),
      mergedDraftMarkdown: draftWithoutTag,
      removedInjectionsHints: [{ pattern_id: 'foo', reason: null }],
      now: new Date(0),
    })
    const out2 = reconcileXfAudit({
      priorAuditJson: flippablePrior(),
      mergedDraftMarkdown: draftWithoutTag,
      removedInjectionsHints: [{ pattern_id: 'foo', reason: '   ' }],
      now: new Date(0),
    })
    expect(out1.overriddenPatterns[0].reviewer_note).toBe('no reason given')
    expect(out2.overriddenPatterns[0].reviewer_note).toBe('no reason given')
  })

  it('ignores orphan hint entries whose pattern_id does not match any flipped pattern', () => {
    const out = reconcileXfAudit({
      priorAuditJson: flippablePrior(),
      mergedDraftMarkdown: draftWithoutTag,
      removedInjectionsHints: [{ pattern_id: 'unrelated', reason: 'r' }, { pattern_id: 'foo', reason: 'good reason' }],
      now: new Date(0),
    })
    expect(out.overriddenPatterns.length).toBe(1)
    expect(out.overriddenPatterns[0].pattern_id).toBe('foo')
    expect(out.overriddenPatterns[0].reviewer_note).toBe('good reason')
  })
})
```

- [ ] **Step 10.2: Run — must PASS (already implemented by Task 7's `resolveReviewerNote`)**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run xfReconciliation.reviewerNote
```

Expected: 4/4 pass. If the empty-string case fails, tighten `resolveReviewerNote` to treat whitespace-only reasons as falsy (the current `.trim().length > 0` check handles this).

- [ ] **Step 10.3: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/test/xfReconciliation.reviewerNote.test.mjs
git commit -m "test(qa-plan-orchestrator): reviewer-note priority (AC-REC-5)"
```

---

## Task 11: Extend `summarizeAudit` for `overriddenByReview` option

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs:122-138`
- Create: `skills/qa-plan-orchestrator/scripts/test/summarizeAudit.overridden.test.mjs`

**ACs:** AC-SUMMARY-1, AC-SUMMARY-4, AC-T-9.

- [ ] **Step 11.1: Write the failing test**

```javascript
// skills/qa-plan-orchestrator/scripts/test/summarizeAudit.overridden.test.mjs
import { describe, it, expect } from 'vitest'
import { summarizeAudit } from '../lib/xfAuditTransformer.mjs'

const audit = (overrides = {}) => ({
  schema_version: 1,
  reservoir_size: 4,
  verdicts: [
    { pattern_id: 'a', verdict: 'APPLIED', target_category: 'Functional', scenarios: [{ title: 't1' }] },
    { pattern_id: 'b', verdict: 'ALREADY_COVERED', target_category: 'Functional' },
    { pattern_id: 'c', verdict: 'SKIPPED', target_category: 'Functional', reason: 'out-of-scope per draft' },
    { pattern_id: 'd', verdict: 'OVERRIDDEN_BY_REVIEW', target_category: 'Functional', reason: 'rn', scenarios: [] },
  ],
  ...overrides,
})

describe('summarizeAudit overriddenByReview option (AC-SUMMARY-1, AC-T-9)', () => {
  it('defaults overridden_by_review to 0 when option omitted', () => {
    const s = summarizeAudit(audit())
    expect(s.overridden_by_review).toBe(0)
  })

  it('reflects options.overriddenByReview when supplied', () => {
    const s = summarizeAudit(audit(), { overriddenByReview: 1 })
    expect(s.overridden_by_review).toBe(1)
  })

  it('Number-coerces non-numeric input (defensive)', () => {
    const s = summarizeAudit(audit(), { overriddenByReview: '3' })
    expect(s.overridden_by_review).toBe(3)
  })

  it('preserves wallClockMs + driftCount alongside overriddenByReview', () => {
    const s = summarizeAudit(audit(), { wallClockMs: 1500, driftCount: 2, overriddenByReview: 1 })
    expect(s.wall_clock_ms).toBe(1500)
    expect(s.verdict_drift_count).toBe(2)
    expect(s.overridden_by_review).toBe(1)
  })

  it('AC-SUMMARY-4: applied + already_covered + overridden + skipped sums to reservoir_size after reconciliation', () => {
    const s = summarizeAudit(audit(), { overriddenByReview: 1 })
    expect(s.applied + s.already_covered + s.overridden_by_review + s.skipped).toBe(s.reservoir_size)
  })
})
```

- [ ] **Step 11.2: Run — must FAIL (third and fourth tests expect non-zero override count)**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run summarizeAudit.overridden
```

- [ ] **Step 11.3: Edit `xfAuditTransformer.mjs` line 131**

Find the line `overridden_by_review: 0, // populated by item 005` and change it to:

```javascript
    overridden_by_review: Number(options.overriddenByReview || 0), // item 005 AC-SUMMARY-1
```

That is the entire change.

- [ ] **Step 11.4: Run — must PASS**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run summarizeAudit.overridden
```

Expected: 5/5 pass.

- [ ] **Step 11.5: Run all summarizeAudit-touching tests — verify no item 004 regression**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run summarizeAudit
```

Expected: all item 004 summarize tests still pass (they omit `options.overriddenByReview`, which defaults to `0`).

- [ ] **Step 11.6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs \
        skills/qa-plan-orchestrator/scripts/test/summarizeAudit.overridden.test.mjs
git commit -m "feat(qa-plan-orchestrator): summarizeAudit accepts options.overriddenByReview (AC-SUMMARY-1)"
```

---

## Task 12: Idempotency + empty/no-op tests

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/xfReconciliation.idempotent.test.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/xfReconciliation.empty.test.mjs`

**ACs:** AC-REC-10 (idempotency), AC-REC-11 (empty audit no-op), AC-T-5, AC-T-6.

- [ ] **Step 12.1: Write idempotency tests**

```javascript
// skills/qa-plan-orchestrator/scripts/test/xfReconciliation.idempotent.test.mjs
import { describe, it, expect } from 'vitest'
import { reconcileXfAudit } from '../lib/xfReconciliation.mjs'

const audit = () => ({
  schema_version: 1, feature_key: 'F-1', reservoir_size: 2,
  verdicts: [
    { pattern_id: 'flip', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [{ title: '[XF-flip] gone' }] },
    { pattern_id: 'keep', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [{ title: '[XF-keep] survives' }] },
  ],
})

const draftWithKeepOnly = `## Functional\n* P1 [XF-keep] survives\n`

describe('reconcileXfAudit idempotency (AC-REC-10, AC-T-5)', () => {
  it('two calls with identical inputs produce byte-identical output', () => {
    const a = reconcileXfAudit({ priorAuditJson: audit(), mergedDraftMarkdown: draftWithKeepOnly,
                                  removedInjectionsHints: [], now: new Date(0) })
    const b = reconcileXfAudit({ priorAuditJson: audit(), mergedDraftMarkdown: draftWithKeepOnly,
                                  removedInjectionsHints: [], now: new Date(0) })
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })

  it('re-running on already-reconciled audit is a no-op (no new overrides)', () => {
    const first = reconcileXfAudit({ priorAuditJson: audit(), mergedDraftMarkdown: draftWithKeepOnly,
                                      removedInjectionsHints: [], now: new Date(0) })
    const second = reconcileXfAudit({ priorAuditJson: first.reconciledAuditJson,
                                       mergedDraftMarkdown: draftWithKeepOnly,
                                       removedInjectionsHints: [], now: new Date(0) })
    // The previously-flipped pattern is now OVERRIDDEN_BY_REVIEW with empty scenarios.
    // Per AC-REC-4, reconcileOne only flips when verdict === 'APPLIED', so OVERRIDDEN_BY_REVIEW
    // verdicts pass through unchanged → no new overrides surfaced.
    expect(second.overriddenPatterns).toEqual([])
    expect(JSON.stringify(second.reconciledAuditJson)).toBe(JSON.stringify(first.reconciledAuditJson))
  })
})
```

```javascript
// skills/qa-plan-orchestrator/scripts/test/xfReconciliation.empty.test.mjs
import { describe, it, expect } from 'vitest'
import { reconcileXfAudit } from '../lib/xfReconciliation.mjs'

describe('reconcileXfAudit empty audit (AC-REC-11, AC-T-6)', () => {
  it('returns the input unchanged when verdicts is empty', () => {
    const empty = { schema_version: 1, feature_key: 'F-1', reservoir_size: 0, verdicts: [] }
    const out = reconcileXfAudit({ priorAuditJson: empty, mergedDraftMarkdown: '',
                                    removedInjectionsHints: [], now: new Date(0) })
    expect(out.reconciledAuditJson).toBe(empty)
    expect(out.overriddenPatterns).toEqual([])
    expect(out.summaryDelta).toEqual({ overridden_by_review: 0 })
  })

  it('handles missing priorAuditJson defensively', () => {
    const out = reconcileXfAudit({ priorAuditJson: null, mergedDraftMarkdown: '',
                                    removedInjectionsHints: [], now: new Date(0) })
    expect(out.overriddenPatterns).toEqual([])
    expect(out.summaryDelta).toEqual({ overridden_by_review: 0 })
  })
})
```

- [ ] **Step 12.2: Run — should mostly PASS already (the implementation already handles these)**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run xfReconciliation.idempotent xfReconciliation.empty
```

Expected: 4/4 pass with the Task 7 implementation. If anything fails, audit `reconcileXfAudit` for stray mutations or missing early-return on empty.

- [ ] **Step 12.3: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/test/xfReconciliation.idempotent.test.mjs \
        skills/qa-plan-orchestrator/scripts/test/xfReconciliation.empty.test.mjs
git commit -m "test(qa-plan-orchestrator): reconcileXfAudit idempotency + empty no-op (AC-REC-10..11)"
```

---

## Task 13: Implement + test `xf_audit_feedback.jsonl` emission

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs` (add pure helper `composeFeedbackRows`)
- Create: `skills/qa-plan-orchestrator/scripts/test/xfAuditFeedbackEmitter.test.mjs`

**ACs:** AC-FEEDBACK-1..5, AC-T-8.

Design note: the spec is silent on where to put the jsonl-append helper. To keep `runPhase5bReconciliation.mjs` thin, I introduce a pure helper `composeFeedbackRows(overriddenPatterns)` that returns the array of serialized JSON-line strings (without `\n`). The actual append + dedup live in `runPhase5bReconciliation.mjs` (I/O at the edge). The integration test in Task 16 covers the file-write.

- [ ] **Step 13.1: Write the failing tests**

```javascript
// skills/qa-plan-orchestrator/scripts/test/xfAuditFeedbackEmitter.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { composeFeedbackRows } from '../lib/xfReconciliation.mjs'
import { emitFeedbackRows } from '../lib/runPhase5bReconciliation.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'qpo-fb-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe('composeFeedbackRows (AC-FEEDBACK-2)', () => {
  it('produces one JSON line per overridden pattern with the four required fields in order', () => {
    const lines = composeFeedbackRows([
      { pattern_id: 'foo', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'reason1' },
      { pattern_id: 'bar', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'no reason given' },
    ])
    expect(lines).toEqual([
      '{"pattern_id":"foo","original_verdict":"APPLIED","post_review_verdict":"OVERRIDDEN_BY_REVIEW","reviewer_note":"reason1"}',
      '{"pattern_id":"bar","original_verdict":"APPLIED","post_review_verdict":"OVERRIDDEN_BY_REVIEW","reviewer_note":"no reason given"}',
    ])
  })

  it('empty input → empty array', () => {
    expect(composeFeedbackRows([])).toEqual([])
  })
})

describe('emitFeedbackRows (AC-FEEDBACK-1, AC-FEEDBACK-3..5)', () => {
  it('AC-FEEDBACK-4 (zero-override no-op): does NOT create file when input empty', async () => {
    const featureKey = 'TEST-1'
    const outputDir = join(dir, 'output', 'qa-plan-orchestrator', featureKey)
    await emitFeedbackRows([], outputDir)
    expect(existsSync(join(outputDir, 'xf_audit_feedback.jsonl'))).toBe(false)
  })

  it('AC-FEEDBACK-1 + AC-FEEDBACK-2: writes lines to the correct path', async () => {
    const featureKey = 'TEST-2'
    const outputDir = join(dir, 'output', 'qa-plan-orchestrator', featureKey)
    mkdirSync(outputDir, { recursive: true })
    await emitFeedbackRows([
      { pattern_id: 'foo', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r1' },
    ], outputDir)
    const path = join(outputDir, 'xf_audit_feedback.jsonl')
    expect(existsSync(path)).toBe(true)
    const content = readFileSync(path, 'utf8')
    expect(content).toBe('{"pattern_id":"foo","original_verdict":"APPLIED","post_review_verdict":"OVERRIDDEN_BY_REVIEW","reviewer_note":"r1"}\n')
  })

  it('AC-FEEDBACK-3 (dedup): re-running on the same pattern_id does not duplicate the row', async () => {
    const featureKey = 'TEST-3'
    const outputDir = join(dir, 'output', 'qa-plan-orchestrator', featureKey)
    mkdirSync(outputDir, { recursive: true })
    const rows = [
      { pattern_id: 'foo', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r1' },
    ]
    await emitFeedbackRows(rows, outputDir)
    await emitFeedbackRows(rows, outputDir)
    const content = readFileSync(join(outputDir, 'xf_audit_feedback.jsonl'), 'utf8')
    expect(content.split('\n').filter(Boolean).length).toBe(1)
  })

  it('appends a new row for a different pattern_id without disturbing existing rows', async () => {
    const featureKey = 'TEST-4'
    const outputDir = join(dir, 'output', 'qa-plan-orchestrator', featureKey)
    mkdirSync(outputDir, { recursive: true })
    await emitFeedbackRows([{ pattern_id: 'foo', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r1' }], outputDir)
    await emitFeedbackRows([{ pattern_id: 'bar', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r2' }], outputDir)
    const content = readFileSync(join(outputDir, 'xf_audit_feedback.jsonl'), 'utf8')
    const lines = content.split('\n').filter(Boolean)
    expect(lines.length).toBe(2)
    expect(JSON.parse(lines[0]).pattern_id).toBe('foo')
    expect(JSON.parse(lines[1]).pattern_id).toBe('bar')
  })

  it('creates the output directory if it does not exist', async () => {
    const featureKey = 'TEST-5'
    const outputDir = join(dir, 'output', 'qa-plan-orchestrator', featureKey)
    // Do NOT pre-create the dir.
    await emitFeedbackRows([{ pattern_id: 'foo', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r1' }], outputDir)
    expect(existsSync(join(outputDir, 'xf_audit_feedback.jsonl'))).toBe(true)
  })
})
```

- [ ] **Step 13.2: Run — must FAIL** (`composeFeedbackRows` + `emitFeedbackRows` don't exist yet)

```bash
cd skills/qa-plan-orchestrator && npm test -- --run xfAuditFeedbackEmitter
```

- [ ] **Step 13.3: Add `composeFeedbackRows` to `xfReconciliation.mjs`**

Append:

```javascript
/**
 * AC-FEEDBACK-2: serialize override rows in the exact key order the spec requires.
 * Pure: no fs. Caller does the append + dedup.
 *
 * @param {Array<{pattern_id: string, original_verdict: string, post_review_verdict: string, reviewer_note: string}>} overriddenPatterns
 * @returns {string[]}
 */
export function composeFeedbackRows(overriddenPatterns) {
  return (overriddenPatterns || []).map(o => JSON.stringify({
    pattern_id: o.pattern_id,
    original_verdict: o.original_verdict,
    post_review_verdict: o.post_review_verdict,
    reviewer_note: o.reviewer_note,
  }))
}
```

- [ ] **Step 13.4: Stub the `emitFeedbackRows` export in `runPhase5bReconciliation.mjs`** so the test resolves the import

Create the file (its full implementation lands in Task 16; for now, a stub with the right signature passes the import + smoke tests):

```javascript
// skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs
// Thin I/O orchestrator for the Phase 5b reconciliation pass (AC-WIRE-1).
// Composes pure helpers from xfReconciliation.mjs and item 004's xfAuditTransformer.mjs.
// Side effects (fs read/write, env read) isolated here.

import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { composeFeedbackRows } from './xfReconciliation.mjs'

/**
 * AC-FEEDBACK-1,3,4,5: append jsonl rows; dedup per pattern_id; no-op when input empty.
 *
 * @param {Array<{pattern_id: string, original_verdict: string, post_review_verdict: string, reviewer_note: string}>} overriddenPatterns
 * @param {string} outputDir  — absolute path; the function ensures it exists.
 * @returns {Promise<{appended: number, skipped: number}>}
 */
export async function emitFeedbackRows(overriddenPatterns, outputDir) {
  if (!overriddenPatterns || overriddenPatterns.length === 0) {
    return { appended: 0, skipped: 0 }
  }
  await mkdir(outputDir, { recursive: true })
  const path = join(outputDir, 'xf_audit_feedback.jsonl')
  const seen = await loadSeenPatternIds(path)
  const fresh = overriddenPatterns.filter(o => !seen.has(o.pattern_id))
  if (fresh.length === 0) return { appended: 0, skipped: overriddenPatterns.length }
  const lines = composeFeedbackRows(fresh)
  await appendFile(path, lines.join('\n') + '\n', 'utf8')
  return { appended: fresh.length, skipped: overriddenPatterns.length - fresh.length }
}

async function loadSeenPatternIds(path) {
  if (!existsSync(path)) return new Set()
  const content = await readFile(path, 'utf8')
  const out = new Set()
  for (const line of content.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try { out.add(JSON.parse(trimmed).pattern_id) } catch { /* skip malformed */ }
  }
  return out
}
```

- [ ] **Step 13.5: Run — must PASS**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run xfAuditFeedbackEmitter
```

Expected: 7/7 pass.

- [ ] **Step 13.6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs \
        skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs \
        skills/qa-plan-orchestrator/scripts/test/xfAuditFeedbackEmitter.test.mjs
git commit -m "feat(qa-plan-orchestrator): xf_audit_feedback.jsonl emitter + dedup (AC-FEEDBACK-1..5)"
```

---

## Task 14: Land the QPO `noFeatureCoupling.test.mjs` + `forbidden-tokens.txt`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/forbidden-tokens.txt`
- Create: `skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.test.mjs`

**ACs:** AC-GUARD-1, AC-GUARD-2, AC-GUARD-3, AC-GUARD-4, AC-T-13.

The seed list is **byte-identical** to the gap-miner copy after Task 2's update.

- [ ] **Step 14.1: Create the seed-list file**

```
# Seed list from source spec §9. Add tokens on PR catches. Lowercased; matched case-insensitively.
# Tokens wrapped \btoken\b match whole words only (e.g., \bios\b matches "iOS" but not "scenarios").
# Bare tokens match as substrings (e.g., selkey matches "mySelKeyVar").
personal view
dark mode
\bios\b
image
dossier
shortcut
library mobile
selkey
```

- [ ] **Step 14.2: Verify byte-identity with the gap-miner copy**

```bash
diff skills/qa-plan-orchestrator/scripts/test/forbidden-tokens.txt \
     skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt
```

Expected: empty output (byte-identical).

- [ ] **Step 14.3: Create `noFeatureCoupling.test.mjs`**

```javascript
// skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve, join } from 'node:path'
import { scanForForbiddenTokens } from '../../../qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const LIB_DIR = resolve(TEST_DIR, '../lib')
const TOKENS_FILE = join(TEST_DIR, 'forbidden-tokens.txt')

describe('noFeatureCoupling guard (AC-GUARD-1..4, AC-T-13)', () => {
  it('forbidden-tokens.txt exists and contains the §9 seed list (with \\bios\\b sigil)', () => {
    const txt = readFileSync(TOKENS_FILE, 'utf8')
    for (const tok of ['personal view', 'dark mode', '\\bios\\b', 'image', 'dossier', 'shortcut', 'library mobile', 'selkey']) {
      expect(txt).toMatch(new RegExp('^' + tok.replace(/\\/g, '\\\\') + '$', 'm'))
    }
  })

  it('scripts/lib/**/*.{mjs,sh} contains zero forbidden tokens (case-insensitive)', () => {
    const findings = scanForForbiddenTokens(LIB_DIR, TOKENS_FILE)
    if (findings.length > 0) {
      const summary = findings.slice(0, 10).map(f => `${f.file}:${f.line} [${f.token}]`).join('\n  ')
      throw new Error(`forbidden-tokens guard found ${findings.length} hits in scripts/lib/. First 10:\n  ${summary}\nResolve per item 005 AC-GUARD-4 (rephrase or add sigil).`)
    }
    expect(findings).toEqual([])
  })
})
```

Note: the cross-skill import `'../../../qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs'` is a relative path; the leading `../../..` walks from `skills/qa-plan-orchestrator/scripts/test/` to the repo root and back down to gap-miner. AC-X-1 (no new top-level npm deps) is preserved because this is a relative import, not a package.

- [ ] **Step 14.4: Run — must PASS**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run noFeatureCoupling
```

Expected: both tests pass. If the second test fails, the impl agent re-runs the seed-list scanner (Task 3.3 invocation) and resolves the remaining hits before continuing. **The plan does not progress past this step until the guard is green.**

- [ ] **Step 14.5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/test/forbidden-tokens.txt \
        skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.test.mjs
git commit -m "feat(qa-plan-orchestrator): forbidden-tokens guard ships green from day 1 (AC-GUARD-1..4)"
```

---

## Task 15: Add the `noFeatureCoupling.guard.test.mjs` self-validation file in QPO

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.guard.test.mjs`

**ACs:** AC-GUARD-3, AC-GUARD-5, AC-GUARD-6, AC-T-14.

- [ ] **Step 15.1: Create the file**

```javascript
// skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.guard.test.mjs
// Self-validation for the QPO forbidden-tokens guard (mirrors the gap-miner
// guard.test.mjs structure). Uses mkdtempSync — does not touch the live tree.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scanForForbiddenTokens } from '../../../qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'qpo-guard-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe('QPO guard self-validation (AC-T-14)', () => {
  it('detects a seed token in a synthetic lib file', () => {
    const lib = join(dir, 'lib'); mkdirSync(lib)
    const tokens = join(dir, 'tokens.txt')
    writeFileSync(tokens, 'dossier\n')
    writeFileSync(join(lib, 'leaky.mjs'), 'const x = "dossier"\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
    expect(findings[0].token).toBe('dossier')
  })

  it('\\bios\\b sigil does NOT match the substring inside "scenarios"', () => {
    const lib = join(dir, 'lib'); mkdirSync(lib)
    const tokens = join(dir, 'tokens.txt')
    writeFileSync(tokens, '\\bios\\b\n')
    writeFileSync(join(lib, 'has-scenarios.mjs'), 'const scenarios = []\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings).toEqual([])
  })

  it('\\bios\\b sigil matches "iOS device" (whole word, case-insensitive)', () => {
    const lib = join(dir, 'lib'); mkdirSync(lib)
    const tokens = join(dir, 'tokens.txt')
    writeFileSync(tokens, '\\bios\\b\n')
    writeFileSync(join(lib, 'has-ios.mjs'), 'const x = "iOS device"\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
  })

  it('files outside the lib glob (test/) are not scanned', () => {
    const lib = join(dir, 'lib_does_not_exist_yet')
    const tokens = join(dir, 'tokens.txt')
    writeFileSync(tokens, 'dossier\n')
    // Create files only under a sibling test/ dir — should not be visited.
    const test = join(dir, 'test'); mkdirSync(test)
    writeFileSync(join(test, 'fake.test.mjs'), 'const x = "dossier"\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings).toEqual([])
  })

  it('honors comments and blank lines in forbidden-tokens.txt', () => {
    const lib = join(dir, 'lib'); mkdirSync(lib)
    const tokens = join(dir, 'tokens.txt')
    writeFileSync(tokens, '# a comment\n\ndossier\n')
    writeFileSync(join(lib, 'leaky.mjs'), 'const x = "dossier"\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
  })
})
```

- [ ] **Step 15.2: Run — must PASS**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run noFeatureCoupling.guard
```

Expected: 5/5 pass.

- [ ] **Step 15.3: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.guard.test.mjs
git commit -m "test(qa-plan-orchestrator): guard self-validation (substring + \\bios\\b sigil)"
```

---

## Task 16: Implement + wire `runPhase5bReconciliation.mjs`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs` (extend the Task 13 stub with the full orchestrator)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:1059-1067` (hook the call)
- Create: `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.disabled.test.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.noAudit.test.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.integration.test.mjs`

**ACs:** AC-WIRE-1, AC-WIRE-2, AC-WIRE-3, AC-WIRE-4, AC-WIRE-5, AC-WIRE-6, AC-SUMMARY-2, AC-SUMMARY-3, AC-T-10, AC-T-11, AC-T-12.

- [ ] **Step 16.1: Write the failing disabled-path test**

```javascript
// skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.disabled.test.mjs
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, writeFileSync, existsSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhase5bReconciliation } from '../lib/runPhase5bReconciliation.mjs'

let runDir, oldEnabled, oldDisabled
beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'rec-disabled-'))
  oldEnabled = process.env.FQPO_XF_AUDIT_ENABLED
  oldDisabled = process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
})
afterEach(() => {
  rmSync(runDir, { recursive: true, force: true })
  process.env.FQPO_XF_AUDIT_ENABLED = oldEnabled
  process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI = oldDisabled
})

describe('runPhase5bReconciliation disabled path (AC-WIRE-5, AC-T-10)', () => {
  it('returns no-op when FQPO_XF_AUDIT_ENABLED is unset/false (no fs reads beyond env check)', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'false'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    // Pre-create xf_audit.json to confirm the function does NOT read it.
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify({ schema_version: 1, verdicts: [] }))
    const result = await runPhase5bReconciliation('TEST-1', runDir, { draftPath: join(runDir, 'drafts/x.md'), state: { task: {} } })
    expect(result).toEqual({ skipped: true, reason: 'disabled-by-env' })
  })

  it('returns no-op when FQPO_XF_AUDIT_DISABLED_BY_CLI=true', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI = 'true'
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify({ schema_version: 1, verdicts: [] }))
    const result = await runPhase5bReconciliation('TEST-2', runDir, { draftPath: join(runDir, 'drafts/x.md'), state: { task: {} } })
    expect(result).toEqual({ skipped: true, reason: 'disabled-by-cli' })
  })
})
```

- [ ] **Step 16.2: Write the no-audit-file test**

```javascript
// skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.noAudit.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhase5bReconciliation } from '../lib/runPhase5bReconciliation.mjs'

let runDir, oldEnabled
beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'rec-noaudit-'))
  oldEnabled = process.env.FQPO_XF_AUDIT_ENABLED
  process.env.FQPO_XF_AUDIT_ENABLED = 'true'
  delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
})
afterEach(() => {
  rmSync(runDir, { recursive: true, force: true })
  process.env.FQPO_XF_AUDIT_ENABLED = oldEnabled
})

describe('runPhase5bReconciliation no audit (AC-REC-12, AC-T-11)', () => {
  it('skips cleanly when xf_audit.json is absent', async () => {
    const result = await runPhase5bReconciliation('TEST-1', runDir, { draftPath: join(runDir, 'drafts/x.md'), state: { task: {} } })
    expect(result).toEqual({ skipped: true, reason: 'no-audit-file' })
  })
})
```

- [ ] **Step 16.3: Write the integration test**

```javascript
// skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.integration.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhase5bReconciliation } from '../lib/runPhase5bReconciliation.mjs'

let workdir, runDir, outputDir, oldEnabled, oldCwd
beforeEach(() => {
  workdir = mkdtempSync(join(tmpdir(), 'rec-int-'))
  runDir = join(workdir, 'run')
  outputDir = join(workdir, 'output', 'qa-plan-orchestrator', 'TEST-INT-1')
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  oldEnabled = process.env.FQPO_XF_AUDIT_ENABLED
  process.env.FQPO_XF_AUDIT_ENABLED = 'true'
  delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
  // Override the QPO output base via env (see runPhase5bReconciliation impl).
  process.env.FQPO_OUTPUT_BASE = join(workdir, 'output')
  oldCwd = process.cwd()
})
afterEach(() => {
  rmSync(workdir, { recursive: true, force: true })
  process.env.FQPO_XF_AUDIT_ENABLED = oldEnabled
  delete process.env.FQPO_OUTPUT_BASE
})

const audit = {
  schema_version: 1,
  feature_key: 'TEST-INT-1',
  reservoir_size: 3,
  verdicts: [
    { pattern_id: 'all_removed', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [{ title: '[XF-all_removed] gone1' }, { title: '[XF-all_removed] gone2' }] },
    { pattern_id: 'survivor', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [{ title: '[XF-survivor] survives' }] },
    { pattern_id: 'cc', verdict: 'APPLIED', target_category: 'cross-cut AC', reasoning: ['r'],
      cross_cut_attachments: [{ scenario_match_pattern: 'foo', anchor_target: 'xf-cc' }],
      scenarios: [] },
  ],
}

const mergedDraft = `# Feature QA Plan (TEST-INT-1)\n\n## Functional\n* P1 [XF-survivor] survives\n\n## Journey Synthesis Table\n| j | h | i | r | e | n |\n| --- | --- | --- | --- | --- | --- |\n| j1 | a | — | — | e | — |\n`

const priorSummary = {
  schema_version: 1,
  reservoir_size: 3,
  applied: 3,
  already_covered: 0,
  skipped: 0,
  overridden_by_review: 0,
  scenarios_injected: 3,
  cross_cut_bullets_attached: 1,
  wall_clock_ms: 1500,
  verdict_drift_count: 0,
}

describe('runPhase5bReconciliation full integration (AC-WIRE-1..3, AC-FEEDBACK-*, AC-T-12)', () => {
  it('flips the all_removed pattern, writes jsonl, rewrites xf_audit.json + summary, sibling draft', async () => {
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify(audit, null, 2) + '\n')
    writeFileSync(join(runDir, 'xf_audit_summary.json'), JSON.stringify(priorSummary, null, 2) + '\n')
    const draftPath = join(runDir, 'drafts', 'qa_plan_phase5b_r1.md')
    writeFileSync(draftPath, mergedDraft)

    const state = { task: { latest_draft_path: draftPath, latest_draft_phase: 'phase5b', phase5b_round: 1 } }
    const result = await runPhase5bReconciliation('TEST-INT-1', runDir, { draftPath, state })

    // (a) feedback jsonl has one row for the removed pattern.
    const jsonl = readFileSync(join(outputDir, 'xf_audit_feedback.jsonl'), 'utf8')
    const lines = jsonl.split('\n').filter(Boolean)
    expect(lines.length).toBe(1)
    expect(JSON.parse(lines[0])).toMatchObject({
      pattern_id: 'all_removed',
      original_verdict: 'APPLIED',
      post_review_verdict: 'OVERRIDDEN_BY_REVIEW',
      reviewer_note: 'no reason given',
    })

    // (b) xf_audit.json rewritten with flipped verdict.
    const updatedAudit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(updatedAudit.verdicts.find(v => v.pattern_id === 'all_removed').verdict).toBe('OVERRIDDEN_BY_REVIEW')
    expect(updatedAudit.verdicts.find(v => v.pattern_id === 'survivor').verdict).toBe('APPLIED')
    expect(updatedAudit.verdicts.find(v => v.pattern_id === 'cc').verdict).toBe('APPLIED')

    // (c) summary updated.
    const updatedSummary = JSON.parse(readFileSync(join(runDir, 'xf_audit_summary.json'), 'utf8'))
    expect(updatedSummary.overridden_by_review).toBe(1)
    expect(updatedSummary.wall_clock_ms).toBe(1500) // preserved (AC-SUMMARY-3)
    expect(updatedSummary.verdict_drift_count).toBe(0) // preserved

    // (d) sibling reconciled draft exists.
    const reconciledPath = join(runDir, 'drafts', 'qa_plan_phase5b_r1_reconciled.md')
    expect(existsSync(reconciledPath)).toBe(true)
    const reconciledContent = readFileSync(reconciledPath, 'utf8')
    expect(reconciledContent).toMatch(/### Overridden by review/)
    expect(reconciledContent).toMatch(/\[XF-all_removed\]/)

    // (e) state.task.latest_draft_path was updated.
    expect(state.task.latest_draft_path).toBe(reconciledPath)
    expect(result.overriddenCount).toBe(1)
  })

  it('AC-FEEDBACK-4: zero-override path leaves filesystem untouched (no jsonl, no reconciled draft, no rewritten audit)', async () => {
    // Use only the survivor + cross-cut verdicts → zero overrides.
    const noOverrideAudit = { ...audit, reservoir_size: 2, verdicts: audit.verdicts.slice(1) }
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify(noOverrideAudit, null, 2) + '\n')
    writeFileSync(join(runDir, 'xf_audit_summary.json'), JSON.stringify(priorSummary, null, 2) + '\n')
    const draftPath = join(runDir, 'drafts', 'qa_plan_phase5b_r1.md')
    writeFileSync(draftPath, mergedDraft)

    const state = { task: { latest_draft_path: draftPath, latest_draft_phase: 'phase5b', phase5b_round: 1 } }
    const result = await runPhase5bReconciliation('TEST-INT-1', runDir, { draftPath, state })

    expect(result.overriddenCount).toBe(0)
    expect(existsSync(join(outputDir, 'xf_audit_feedback.jsonl'))).toBe(false)
    expect(existsSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1_reconciled.md'))).toBe(false)
    expect(state.task.latest_draft_path).toBe(draftPath) // unchanged
  })
})
```

- [ ] **Step 16.4: Run all three tests — must FAIL initially**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run runPhase5bReconciliation
```

- [ ] **Step 16.5: Flesh out `runPhase5bReconciliation.mjs`**

Replace the file (currently a stub with just `emitFeedbackRows`) with the full orchestrator:

```javascript
// skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs
// Thin I/O orchestrator for the Phase 5b reconciliation pass (AC-WIRE-1).
// Composes pure helpers from xfReconciliation.mjs and xfAuditTransformer.mjs.
// Side effects (fs read/write, env read) isolated here. Wall-clock-fast: no LLM.

import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { isXfAuditEnabled, isXfAuditDisabledByCli } from './xfAuditEnv.mjs'
import { reconcileXfAudit, parseRemovedInjectionsHints, composeFeedbackRows } from './xfReconciliation.mjs'
import { applyXfAudit, summarizeAudit } from './xfAuditTransformer.mjs'

const LOG_TAG = '[phase5b-reconcile]'

/**
 * AC-WIRE-1..6, AC-SUMMARY-2..4: Phase 5b reconciliation orchestrator.
 *
 * @param {string} featureId
 * @param {string} runDir
 * @param {{ draftPath: string, state: object, reservoir?: object[] }} ctx
 * @returns {Promise<{skipped: true, reason: string} | {overriddenCount: number, reconciledDraftPath: string|null}>}
 */
export async function runPhase5bReconciliation(featureId, runDir, ctx) {
  if (!isXfAuditEnabled(process.env)) {
    console.log(`${LOG_TAG} FQPO_XF_AUDIT_ENABLED is false; skipping`)
    return { skipped: true, reason: 'disabled-by-env' }
  }
  if (isXfAuditDisabledByCli(process.env)) {
    console.log(`${LOG_TAG} disabled via --no-xf-audit; skipping`)
    return { skipped: true, reason: 'disabled-by-cli' }
  }

  const auditPath = join(runDir, 'xf_audit.json')
  if (!existsSync(auditPath)) {
    console.log(`${LOG_TAG} no xf_audit.json (Phase 4.5 was disabled or unrun); skipping reconciliation`)
    return { skipped: true, reason: 'no-audit-file' }
  }

  const priorAuditJson = await readJsonFile(auditPath)
  const draftPath = ctx.draftPath
  const mergedDraftMarkdown = await readFile(draftPath, 'utf8')

  // Forward-compat: scrape the checkpoint-delta for `## Removed XF Injections`.
  const checkpointDeltaPath = join(runDir, 'context', `checkpoint_delta_${featureId}.md`)
  const checkpointDeltaContent = existsSync(checkpointDeltaPath) ? await readFile(checkpointDeltaPath, 'utf8') : ''
  const removedInjectionsHints = parseRemovedInjectionsHints(checkpointDeltaContent)

  const reconciliation = reconcileXfAudit({ priorAuditJson, mergedDraftMarkdown, removedInjectionsHints, now: new Date() })

  if (reconciliation.overriddenPatterns.length === 0) {
    console.log(`${LOG_TAG} 0 patterns overridden by review; no changes`)
    return { overriddenCount: 0, reconciledDraftPath: null }
  }

  // Read prior summary for wall_clock_ms + verdict_drift_count preservation (AC-SUMMARY-3).
  const summaryPath = join(runDir, 'xf_audit_summary.json')
  const priorSummary = existsSync(summaryPath) ? await readJsonFile(summaryPath) : {}
  const updatedSummary = summarizeAudit(reconciliation.reconciledAuditJson, {
    wallClockMs: Number(priorSummary.wall_clock_ms || 0),
    driftCount: Number(priorSummary.verdict_drift_count || 0),
    overriddenByReview: reconciliation.overriddenPatterns.length,
  })

  // Re-render the audit section via item 004's applyXfAudit (idempotent: replaces existing section).
  const reservoir = reconstructReservoirFromAudit(priorAuditJson)
  const transformed = applyXfAudit({
    auditJson: reconciliation.reconciledAuditJson,
    reservoir,
    draftMarkdown: mergedDraftMarkdown,
    priorAuditJson,
    now: new Date(),
  })
  const reconciledDraftContent = transformed.appendsToDraft?.[0]?.content || mergedDraftMarkdown

  // AC-WIRE-3: write the sibling _reconciled.md.
  const reconciledDraftPath = draftPath.replace(/\.md$/, '_reconciled.md')
  await writeFile(reconciledDraftPath, reconciledDraftContent, 'utf8')

  // Overwrite xf_audit.json + xf_audit_summary.json.
  await writeFile(auditPath, JSON.stringify(reconciliation.reconciledAuditJson, null, 2) + '\n', 'utf8')
  await writeFile(summaryPath, JSON.stringify(updatedSummary, null, 2) + '\n', 'utf8')

  // Append jsonl feedback rows.
  const outputDir = resolveOutputDir(featureId)
  await emitFeedbackRows(reconciliation.overriddenPatterns, outputDir)

  // Update task state — caller (postValidatePhase5b) will saveState.
  if (ctx.state && ctx.state.task) {
    ctx.state.task.latest_draft_path = reconciledDraftPath
  }

  console.log(`${LOG_TAG} ${reconciliation.overriddenPatterns.length} pattern(s) overridden by review; appended to ${join(outputDir, 'xf_audit_feedback.jsonl')}`)
  return { overriddenCount: reconciliation.overriddenPatterns.length, reconciledDraftPath }
}

/**
 * AC-FEEDBACK-1,3,4,5: append jsonl rows; dedup per pattern_id; no-op when input empty.
 * Exported for direct unit testing (xfAuditFeedbackEmitter.test.mjs).
 */
export async function emitFeedbackRows(overriddenPatterns, outputDir) {
  if (!overriddenPatterns || overriddenPatterns.length === 0) {
    return { appended: 0, skipped: 0 }
  }
  await mkdir(outputDir, { recursive: true })
  const path = join(outputDir, 'xf_audit_feedback.jsonl')
  const seen = await loadSeenPatternIds(path)
  const fresh = overriddenPatterns.filter(o => !seen.has(o.pattern_id))
  if (fresh.length === 0) return { appended: 0, skipped: overriddenPatterns.length }
  const lines = composeFeedbackRows(fresh)
  await appendFile(path, lines.join('\n') + '\n', 'utf8')
  return { appended: fresh.length, skipped: overriddenPatterns.length - fresh.length }
}

async function loadSeenPatternIds(path) {
  if (!existsSync(path)) return new Set()
  const content = await readFile(path, 'utf8')
  const out = new Set()
  for (const line of content.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try { out.add(JSON.parse(trimmed).pattern_id) } catch { /* skip malformed */ }
  }
  return out
}

async function readJsonFile(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

function resolveOutputDir(featureId) {
  const base = process.env.FQPO_OUTPUT_BASE || join(process.cwd(), 'output')
  return join(base, 'qa-plan-orchestrator', featureId)
}

/**
 * AC-REC-7 reservoir shim: applyXfAudit's idempotent path (alreadyHasAudit=true)
 * reads only `reservoir.length` and `reservoir[*].status`. We reconstruct a
 * minimal reservoir from the prior audit json so the reconciliation pass
 * doesn't need to re-invoke the wiki-retrieval facade.
 */
function reconstructReservoirFromAudit(priorAuditJson) {
  return (priorAuditJson?.verdicts || []).map(v => ({ pattern_id: v.pattern_id, status: 'published' }))
}
```

Notes on AC-WIRE-2: the orchestrator receives `draftPath` from the caller (resolved upstream via the non-exported `resolveDraftPath` inside `runPhase.mjs`). The orchestrator does NOT call `resolveDraftPath` itself — it trusts the caller's resolution, per the AC-WIRE-2 discipline.

Notes on AC-REC-7 + idempotency: when `applyXfAudit` re-renders the audit section on a draft that already contains one, it short-circuits scenario re-injection (line 152 `alreadyHasAudit = /^## Cross-Functional Coverage Audit/m.test(draftMarkdown)`). The reconciled draft already has the section, so `applyXfAudit` simply swaps in the new table — exactly what we want.

- [ ] **Step 16.6: Run the three orchestrator tests — must PASS**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run runPhase5bReconciliation
```

Expected: all tests in disabled, noAudit, integration suites pass.

- [ ] **Step 16.7: Wire into `runPhase.mjs` `postValidatePhase5b`**

In `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`, find the block at lines 1057-1063:

```javascript
  if (unsatisfiedBlockingRequirements.length > 0) {
    throw new Error(`phase5b cannot recommend shipment while blocking request requirements remain unsatisfied: ${unsatisfiedBlockingRequirements.join(', ')}`)
  }

  state.task.current_phase = 'phase_5b_checkpoint_refactor'
  state.task.return_to_phase = extractReturnToPhase(checkpointDeltaContent, ['## Final Disposition'])
  updateLatestDraftMetadata(state.task, draftPath, 'phase5b')
```

Insert a try/catch immediately after line 1059 (the `unsatisfiedBlockingRequirements` `throw` statement), BEFORE `state.task.current_phase = ...`. Also add an import at the top of the file:

```javascript
// near other lib imports at the top of runPhase.mjs:
import { runPhase5bReconciliation } from './runPhase5bReconciliation.mjs'
```

Then insert:

```javascript
  if (unsatisfiedBlockingRequirements.length > 0) {
    throw new Error(`phase5b cannot recommend shipment while blocking request requirements remain unsatisfied: ${unsatisfiedBlockingRequirements.join(', ')}`)
  }

  // Item 005 (AC-WIRE-4): non-fatal reconciliation pass. Failure logs but proceeds.
  try {
    await runPhase5bReconciliation(featureId, runDir, { draftPath, state })
  } catch (err) {
    console.warn(`[phase5b-reconcile] non-fatal error: ${err && err.message ? err.message : err}; proceeding with un-reconciled draft.`)
  }

  state.task.current_phase = 'phase_5b_checkpoint_refactor'
  state.task.return_to_phase = extractReturnToPhase(checkpointDeltaContent, ['## Final Disposition'])
  // If reconciliation rewrote latest_draft_path, prefer that; otherwise use draftPath.
  updateLatestDraftMetadata(state.task, state.task.latest_draft_path || draftPath, 'phase5b')
```

The single tweak to `updateLatestDraftMetadata` honors the reconciliation's possible mutation: if `state.task.latest_draft_path` was reset to `..._reconciled.md`, that path wins; otherwise the original `draftPath` is used (no-override case is byte-identical with item 004).

- [ ] **Step 16.8: Run the full runPhase test suite + a postValidate-touching smoke test**

```bash
cd skills/qa-plan-orchestrator && npm test -- --run postValidatePhase5
cd skills/qa-plan-orchestrator && npm test -- --run runPhase5bReconciliation
```

Expected: all tests pass.

- [ ] **Step 16.9: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs \
        skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs \
        skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.disabled.test.mjs \
        skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.noAudit.test.mjs \
        skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.integration.test.mjs
git commit -m "$(cat <<'EOF'
feat(qa-plan-orchestrator): wire Phase 5b reconciliation into postValidatePhase5b

Adds runPhase5bReconciliation.mjs (thin I/O orchestrator) and a non-fatal
try/catch call site inside postValidatePhase5b (runPhase.mjs:1059). The
reconciliation honors FQPO_XF_AUDIT_ENABLED + FQPO_XF_AUDIT_DISABLED_BY_CLI
gates; skips cleanly when xf_audit.json is absent; otherwise re-counts
[XF-<pid>] tags, flips zero-tag APPLIED verdicts to OVERRIDDEN_BY_REVIEW,
appends xf_audit_feedback.jsonl rows (per-feature dedup), rewrites
xf_audit.json + xf_audit_summary.json, and writes a sibling
_reconciled.md draft. AC-WIRE-1..6, AC-SUMMARY-2..4, AC-T-10..12.
EOF
)"
```

---

## Task 17: Full vitest verification + cross-skill regression check

**Files:** (none modified)

**ACs:** AC-T-16 (vitest green), AC-X-6 (strategy-knowledge untouched), AC-X-1 (no new top-level deps).

- [ ] **Step 17.1: Run the QPO test suite**

```bash
cd skills/qa-plan-orchestrator && npm test
```

Expected: ALL tests pass. The new test files added by this item:
- `xfReconciliation.tagCount.test.mjs`
- `xfReconciliation.flip.test.mjs`
- `xfReconciliation.reviewerNote.test.mjs`
- `parseRemovedInjectionsHints.test.mjs`
- `xfReconciliation.idempotent.test.mjs`
- `xfReconciliation.empty.test.mjs`
- `xfAuditTransformer.overridden.test.mjs`
- `xfAuditFeedbackEmitter.test.mjs`
- `summarizeAudit.overridden.test.mjs`
- `runPhase5bReconciliation.disabled.test.mjs`
- `runPhase5bReconciliation.noAudit.test.mjs`
- `runPhase5bReconciliation.integration.test.mjs`
- `noFeatureCoupling.test.mjs`
- `noFeatureCoupling.guard.test.mjs`

- [ ] **Step 17.2: Run the gap-miner test suite (regression)**

```bash
cd skills/qa-plan-gap-miner && npm test
```

Expected: ALL tests pass (especially the existing `noFeatureCoupling.test.mjs` and `noFeatureCoupling.guard.test.mjs` with the new whole-word sigil tests appended in Task 1).

- [ ] **Step 17.3: Confirm strategy-knowledge was not touched**

```bash
git diff --stat skills/strategy-knowledge/
```

Expected: empty output (AC-X-6).

- [ ] **Step 17.4: Confirm no new top-level npm deps**

```bash
git diff -- package.json package-lock.json
```

Expected: empty (or only formatting whitespace) — no new dependencies.

- [ ] **Step 17.5: Confirm zero LLM-dispatch in new modules (AC-X-5)**

```bash
grep -rE "(callBridge|runSubagent|spawn_manifest_|runSingleAgent)" \
  skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs \
  skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs
```

Expected: zero hits.

- [ ] **Step 17.6: File-size discipline check (AC-X-4)**

```bash
wc -l skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs \
      skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs \
      skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs \
      skills/qa-plan-orchestrator/scripts/lib/renderXfAuditTable.mjs \
      skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs
```

Expected: all under 200 LOC except possibly `runPhase.mjs` (already 1754 LOC pre-item-005; this item adds ~8 lines, so ~1762 — same creep-rate as item 004 per AC-X-4).

- [ ] **Step 17.7: Manual one-shot live-guard re-check**

```bash
node -e "
import('./skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs').then(({scanForForbiddenTokens}) => {
  const r = scanForForbiddenTokens('skills/qa-plan-orchestrator/scripts/lib',
                                   'skills/qa-plan-orchestrator/scripts/test/forbidden-tokens.txt');
  if (r.length > 0) {
    console.error('GUARD VIOLATION:', r.length, 'hits');
    for (const f of r) console.error(' ', f.file + ':' + f.line + ' [' + f.token + ']');
    process.exit(1);
  } else {
    console.log('GUARD CLEAN: 0 hits across', 'skills/qa-plan-orchestrator/scripts/lib');
  }
});
"
```

Expected: `GUARD CLEAN: 0 hits`.

---

## 3. Verification commands (run-all)

These commands together verify the full item 005 surface. They should all return zero exit codes:

```bash
# QPO + gap-miner test suites green:
cd skills/qa-plan-orchestrator && npm test
cd skills/qa-plan-gap-miner && npm test

# Cross-skill regression — strategy-knowledge untouched:
cd /Users/xuyin/Documents/Repository/qa-skills && \
  git diff --stat skills/strategy-knowledge/ | grep -q . && \
  echo "AC-X-6 VIOLATION" || echo "AC-X-6 OK"

# QPO forbidden-tokens guard live cycle (plant + remove):
cd /Users/xuyin/Documents/Repository/qa-skills && \
  echo "const x = 'dossier'" > skills/qa-plan-orchestrator/scripts/lib/_temp_violation.mjs && \
  cd skills/qa-plan-orchestrator && npm test -- --run noFeatureCoupling.test 2>&1 | grep -q "1 failed" && echo "GUARD FIRED OK"
cd /Users/xuyin/Documents/Repository/qa-skills && \
  rm skills/qa-plan-orchestrator/scripts/lib/_temp_violation.mjs && \
  cd skills/qa-plan-orchestrator && npm test -- --run noFeatureCoupling.test && echo "GUARD CLEAR OK"

# Reconciliation smoke test (already covered by the integration test in Task 16.3):
cd skills/qa-plan-orchestrator && npm test -- --run runPhase5bReconciliation.integration
```

---

## 4. Acceptance-criteria coverage matrix

All 59 ACs from `005-spec.md` map to a task:

| AC | Task | Verification |
|---|---|---|
| AC-REC-1 (module placement + pure planner signature) | Task 5, 7 | `xfReconciliation.mjs` exports; flip + idempotency tests |
| AC-REC-2 (countInlineTags) | Task 4, 5 | `xfReconciliation.tagCount.test.mjs` |
| AC-REC-3 (audit-table-row exclusion) | Task 4, 5 | `xfReconciliation.tagCount.test.mjs` body-vs-audit split case |
| AC-REC-4 (verdict-flip rule) | Task 6, 7 | `xfReconciliation.flip.test.mjs` |
| AC-REC-5 (reviewer-note resolution) | Task 7, 10 | `xfReconciliation.reviewerNote.test.mjs` |
| AC-REC-6 (scenario-count rewrite on partial removal) | Task 6, 7 | `xfReconciliation.flip.test.mjs` partial case |
| AC-REC-7 (audit-section re-render via applyXfAudit) | Task 16 | `runPhase5bReconciliation.integration.test.mjs` |
| AC-REC-8 (renderAuditTable OVERRIDDEN_BY_REVIEW row + counter clause) | Task 8 | `xfAuditTransformer.overridden.test.mjs` |
| AC-REC-9 (parseRemovedInjectionsHints) | Task 9 | `parseRemovedInjectionsHints.test.mjs` |
| AC-REC-10 (idempotent re-runs) | Task 12 | `xfReconciliation.idempotent.test.mjs` |
| AC-REC-11 (no-op empty audit) | Task 12 | `xfReconciliation.empty.test.mjs` |
| AC-REC-12 (no-op missing xf_audit.json) | Task 16 | `runPhase5bReconciliation.noAudit.test.mjs` |
| AC-FEEDBACK-1 (jsonl path) | Task 13, 16 | `xfAuditFeedbackEmitter.test.mjs` + integration |
| AC-FEEDBACK-2 (row shape + key order) | Task 13 | `xfAuditFeedbackEmitter.test.mjs` |
| AC-FEEDBACK-3 (append + dedup) | Task 13 | `xfAuditFeedbackEmitter.test.mjs` |
| AC-FEEDBACK-4 (zero-override no-op) | Task 13, 16 | `xfAuditFeedbackEmitter.test.mjs` + integration |
| AC-FEEDBACK-5 (consumer surface) | Task 17 | manual `grep -n "xf_audit_feedback" skills/qa-plan-gap-miner/scripts/lib/` |
| AC-SUMMARY-1 (summarizeAudit extension) | Task 11 | `summarizeAudit.overridden.test.mjs` |
| AC-SUMMARY-2 (runPhase4_5.mjs unchanged) | Task 11 | `git diff -- skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` (zero changes) |
| AC-SUMMARY-3 (xf_audit_summary.json re-write) | Task 16 | `runPhase5bReconciliation.integration.test.mjs` (c) |
| AC-SUMMARY-4 (counter invariant) | Task 11 | `summarizeAudit.overridden.test.mjs` AC-SUMMARY-4 case |
| AC-WIRE-1 (orchestrator module) | Task 16 | `runPhase5bReconciliation.mjs` exports |
| AC-WIRE-2 (resolveDraftPath via caller) | Task 16 | code review: orchestrator receives `draftPath` as parameter |
| AC-WIRE-3 (sibling reconciled draft) | Task 16 | integration test (d) |
| AC-WIRE-4 (hook point) | Task 16 | runPhase.mjs:1059 `try { await runPhase5bReconciliation(...) } catch { warn }` |
| AC-WIRE-5 (runtime-gate symmetry) | Task 16 | `runPhase5bReconciliation.disabled.test.mjs` |
| AC-WIRE-6 (no new phase enumeration entry) | Task 16 | code review: no `phase5b_reconcile` in `PHASE_TO_GATE` |
| AC-GUARD-1 (test file) | Task 14 | `noFeatureCoupling.test.mjs` |
| AC-GUARD-2 (byte-identical seed list) | Task 14 | `diff` between gap-miner + QPO copies returns empty |
| AC-GUARD-3 (scan glob + exclusions) | Task 14, 15 | `noFeatureCoupling.guard.test.mjs` "outside lib glob" case |
| AC-GUARD-4 (guard green from day 1) | Task 1–3, 14 | Task 17.7 manual re-check |
| AC-GUARD-5 (scanner whole-word sigil) | Task 1 | `noFeatureCoupling.guard.test.mjs` (gap-miner) + Task 15 (QPO) |
| AC-GUARD-6 (`\bios\b` in both seed-list files) | Task 2, 14 | both `forbidden-tokens.txt` files |
| AC-GUARD-7 (SKILL.md author-time check) | manual | `grep -ciFf skills/qa-plan-orchestrator/scripts/test/forbidden-tokens.txt skills/qa-plan-orchestrator/SKILL.md` returns 0 |
| AC-GUARD-8 (sigil documentation comment) | Task 2, 14 | header lines 1-3 of both files |
| AC-T-1..15 | each test file | `npm test` |
| AC-T-16 (vitest suite green) | Task 17 | full `npm test` in both skills |
| AC-X-1 (no new top-level deps) | Task 17 | `git diff -- package.json` empty |
| AC-X-2 (FP-style + immutability) | Task 7 | `xfReconciliation.flip.test.mjs` "does not mutate input" case |
| AC-X-3 (item 004 backward compat) | Task 8, 16, 17 | runPhase5bReconciliation zero-override path; xfAuditTransformer.overridden "counter clause omits" case |
| AC-X-4 (file-size discipline) | Task 17 | Step 17.6 `wc -l` |
| AC-X-5 (LLM-vs-plumbing boundary) | Task 17 | Step 17.5 `grep` |
| AC-X-6 (no edits to other skills' lib code beyond carved-out scanner) | Task 17 | `git diff --stat skills/strategy-knowledge/` empty |
| AC-X-7 (telemetry epilogue unchanged) | manual | `git diff -- skills/qa-plan-orchestrator/SKILL.md` empty |
| AC-X-8 (Stage B/C/D scope guard) | §5 of this plan | scope statement |

All 59 ACs accounted for.

---

## 5. What's NOT in this plan

Per AC-X-8 + spec §5, the following are explicitly out-of-scope. If the impl agent is pulled toward any of these, the orchestrator re-scopes, NOT silent inclusion:

- **Teaching Phase 5b's agent to emit `## Removed XF Injections`** — Stage B follow-up. Item 005 ships with the `"no reason given"` default + the optional parser (AC-REC-9); the Phase 5b prompt template (`phaseDescriptions/phase5b.mjs`) is NOT modified.
- **Cross-cut AC bullet reconciliation** (counting `[XF-<pid> applies](#xf-<pid>)` anchored bullets) — Stage B follow-up. Per AC-REC-4 cross-cut clause, cross-cut patterns are NOT flipped based on tag count alone in item 005.
- **Aggregating dissent across features into a summary report** — item 003's gap-miner Phase 2 transformer already consumes the jsonl files via glob (item 003 §5.5 + AC-P2-7); item 005 only emits the files.
- **Promoting articles to `published` (Stage B), Stage C end-to-end validation, Stage D default-on flip** — operator activities outside this autodev backlog.
- **Modifying defects-analysis or gap-miner skills** beyond the cross-skill scanner extension (AC-GUARD-5) and one regression test append (AC-T-15).
- **Adding a `--reconcile-only` CLI flag** — useful but explicit non-goal.
- **A runbook under `docs/agents/`** — Stage D deliverable.
- **`benchmarks/` eval fixtures for the reconciliation pass** — out of scope.
- **Extending the forbidden-tokens seed list beyond §9** — PR catches add tokens iteratively.
- **Modifying `runPhase4_5.mjs` to populate `overridden_by_review` from a prior reconciliation jsonl on subsequent runs** — out of scope; the field's contract is "populated by the post-5b reconciliation pass", and re-running Phase 4.5 resets it to 0 (the next 5b reconciliation re-populates).
- **Item 003 abbreviated-workaround cleanup** — there is nothing to clean up. A grep of `skills/qa-plan-gap-miner/scripts/lib/` finds zero pre-existing occurrences of `scenarios`, `personal view`, `dossier`, or any `ios` whole-word token. Item 003 was authored greenfield-clean against the substring scanner. The OQ-2 recommendation in 005-spec did not, on inspection, require any item 003 cleanup. AC-T-15's regression test confirms substring matching still works post-Task 1 scanner upgrade.

---

## Self-Review

- **Spec coverage:** AC matrix above maps all 59 ACs (AC-REC-1..12, AC-FEEDBACK-1..5, AC-SUMMARY-1..4, AC-WIRE-1..6, AC-GUARD-1..8, AC-T-1..16, AC-X-1..8) to a task. No gaps.
- **Placeholder scan:** No "TBD", "TODO", "implement later", "add validation", or "similar to Task N". Each step contains the actual code or command.
- **Type consistency:** `reconcileXfAudit` always returns `{ reconciledAuditJson, overriddenPatterns, summaryDelta, errors }` (Tasks 6, 7, 12); `composeFeedbackRows` always returns `string[]` of JSON lines (Task 13); `emitFeedbackRows` always returns `{ appended, skipped }` (Tasks 13, 16); `runPhase5bReconciliation` returns `{skipped: true, reason} | {overriddenCount, reconciledDraftPath}` (Task 16). All test fixtures use the same `pattern_id` slug convention (`xf_<lowercase_snake>` per item 004's PATTERN_ID_RE).
- **Temporal ordering:** Tasks 1–3 (scanner upgrade + seed-list update + phase4a rephrase) explicitly precede Task 14 (QPO guard test), inverting the usual TDD red→green order because the guard MUST ship green from day 1 (AC-GUARD-4). This inversion is documented in §3 and at the top of Task 14.
- **Forward-compat parser scope:** `parseRemovedInjectionsHints` is intentionally minimal — one regex for the heading, one regex for bullets, returns `[]` defensively on absence. Roughly 25 LOC in `xfReconciliation.mjs`.

---

## Execution Handoff

Plan complete and saved to `docs/2026-05-21-xf-augmentation/items/005-plan.md`. Two execution options:

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration.

**2. Inline Execution** — Execute tasks in this session using executing-plans, batch execution with checkpoints.

Which approach?

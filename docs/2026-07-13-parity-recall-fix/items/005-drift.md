Verdict: PASS-WITH-NITS

Subagent: sonnet

Item nature: item 005 is a live ACCEPTANCE-RUN exercise per an operational runbook
(`items/005-plan.md`, 9 steps + contingencies), not a pure code-change TDD plan. During the
run, 3 live orchestrator validator defects (numbered 5, 6, 7 in `items/005-notes.md`; defects
1-4 were found and fixed in an earlier session, already committed on this same branch before
this drift check) were found and fixed with TDD. This check verifies the 3 most recent commits
(`239faf65`, `b8c1c192`, `feacb9ac`) plus the acceptance-doc numbers against the actual gitignored
run-tree bundle.

## Method

Read `items/005-plan.md` in full (Step 0-9 + Contingencies + Decisions-likely-to-change), read
`items/005-notes.md` in full (7 live findings, ~500 lines), read the committable
`docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md`. Diffed
`autodev/parity-recall-fix-feature...claude/parity-recall-fix-005` (--stat: 17 files,
+1582/-144), then read the full `git show` for `239faf65`, `b8c1c192`, and `feacb9ac` (code +
test + docs hunks). Cross-read the actual on-disk gitignored bundle
(`output/qa-plan-orchestrator/BCIN-8337/eval/golden_oracle_BCIN-8337.json`), `task.json`, and
`run.json` against every number the acceptance doc asserts. Re-ran the 5 named test files from
the worktree root myself. Grepped `coverage_spine.json` for `;` in the specifically-scoped
fields the acceptance doc claims are clean. Checked NUL bytes and git status/scope.

## Per-defect verification (commits 239faf65, b8c1c192)

**Defect 5 — `validateCoveragePreservationAudit` clarified-retitle false positive.** Notes claim:
new `isClarifiedBodyPreserved(beforeEntry, afterEntry)` — same top layer, block-token overlap
`>0.6` (same threshold `areEquivalentScenarioEntries` uses), no contradictory tokens; wired as
`!equivalentEntry && !clarifiedBodyPreserved` in the `preserved|clarified` gate. Read the actual
diff: matches verbatim — the helper body, the threshold, the wiring at the one call site, and
the comment framing (retitle legitimate, body must survive). Two new tests present: a positive
(title overlap 0.467, body preserved → no failure) and a negative (body genuinely diverged →
still fails). Both read exactly as notes describe. OK.

**Defect 6 — `validateArtifactInventoryCoverage` axis-summing bug.** Notes claim: stop summing
`checklistRows + auditRows`; count only Context-Artifact-Coverage-Audit rows whose
`artifact_section` cell (`cells[1]`) begins `## ` (excluding `(document)` rows); Section Review
Checklist axis no longer summed. Read the actual diff: matches verbatim. Cross-checked the
`cells[1] == artifactSection` column-index assumption against the pre-existing, unrelated
`validateContextCoverageAudit` (same file, ~line 1479) which parses the identical
`## Context Artifact Coverage Audit` table with `cells[1]` already established as
`artifactSection` — the fix's column assumption is consistent with existing table-parsing
convention in the same file, not a new invented index. Four tests updated/added
(equal/missing/phantom + document-exclusion + checklist-non-inflation); all read as described.
OK.

**Defect 7 — `spineCoverageValidator.mjs` Applies-to surface shortcut.** Notes claim: replace
`appliesToBlob.includes(id)` (dead code — the full `<dim>:<value>` id can never appear in a
`surface/mode` join) with `surfaceTokens.has(v)` (exact token match, not substring). Read the
actual diff: matches verbatim, including the "Web is not covered by BI-Web-Report" substring
distinction. Three new tests: covered-via-Applies-to (no iteration, no title mention, no
mapping), a genuinely-uncovered leg still fails, and the substring non-false-positive case. All
present and read as described. OK.

**Nit (not a bug, a scope observation):** the `surfaceTokens.has(v)` shortcut in the live code is
NOT scoped to the `platform-leg` dimension id specifically — it applies inside the loop over
*every* dimension's values. If a future spine ever declared a non-platform dimension value that
happened to be string-identical to a declared surface token, it would also short-circuit as
covered via this shortcut, which is broader than the defect's literal framing ("a platform-leg
value proven by Applies-to surface"). In practice surface tokens (`Library-Report`,
`BI-Web-Report`, etc.) are namespaced and unlikely to collide with other dimensions' values, and
the shipped test suite explicitly proves the adjacent near-miss case (`Web` vs `BI-Web-Report`)
does NOT false-positive. Not a live defect against BCIN-8337's real spine — flagging only as a
latent generalization worth a comment/narrowing in a future pass, not a blocker.

## Acceptance-doc numbers vs the actual on-disk bundle

Read `output/qa-plan-orchestrator/BCIN-8337/eval/golden_oracle_BCIN-8337.json` directly (gitignored,
exists on disk, 24,189 bytes):

| Field | Bundle (actual) | Acceptance doc | Match |
|---|---|---|---|
| `size.bytes` | 69717 | 69,717 | Y |
| `size.scenarioCount` | 89 | 89 | Y |
| `recall.total_golden_leaves` | 96 | 96 | Y |
| `recall.deterministic_covered` | 20 | 20 | Y |
| `recall.judge_covered` | 27 | 27 | Y |
| `recall.residual_count` | 76 | 76 (implied, 96-20) | Y |
| `recall.combined` | 0.48958333... | 0.490 (47/96) | Y (correct rounding) |
| `duplicateRate` | 0 | 0 | Y |
| `calibration.agreement` | 0.75 | 0.75 | Y |
| `calibration.trusted` | False | (implied false) | Y |
| `untrusted` | True | true | Y |

Also cross-checked outside the bundle: `task.json`/`run.json` `drafting_mode: "exhaustive"` (RD-2
assertion), `provisional: [{kind: "figma-pending", ...}]` (PROVISIONAL banner claim),
`qa_plan_final.md` on-disk size 70,334 bytes (matches the doc's stated "rendered file" figure,
distinct from the scorer's 69,717 B measurement of the phase-6 draft — the doc correctly
distinguishes the two), and `priority_budget_diagnostic` byte-identical in both `task.json` and
`run.json` (`candidate_count: 72, compressed_count: 67, band: "pass", budget: 108`) matching the
§8.1 telemetry row in the acceptance doc exactly. No discrepancies found — every number in the
doc traces to the real run-tree artifact, not to a rounded-favorably or hand-typed guess.

**`;`-sanitize CLOSED claim, precisely re-scoped:** the doc claims "0 `;` characters in any
`coverage_spine.json` dimension value or platform_matrix token." A broad grep of the whole file
for `;` finds 14 hits, but all 14 are in free-text `rationale`/`provenance` prose fields (e.g.
"Core Advanced Sort behavior already supports metric sort on rows; BCIN-8337 mirrors..."), which
the claim does not cover — those are narrative fields never parsed as `Iterates:`/`Applies to:`
values. A scoped check of only `dimensions[].values[]` and `platform_matrix[].token`/`.modes[]`
(the fields the Item-001 sanitizer actually targets) finds 0 hits. The claim is precise and
correct as scoped; my first broader grep was a false alarm on my own part, resolved by reading
the claim's exact wording.

## TODOS.md / 001-implementation-summary.md language check

Read the `feacb9ac` diff for both files in full. Numbers transcribed (47/96=49.0%, 20
deterministic/0.208, 27 judge/0.281, calibration 75%/68.4%→75%, size 89/69,717 vs the 60,667
gate) all match the bundle and the acceptance doc exactly — no rounding in a favorable direction,
no dropped MISS/NOT-CERTIFIED framing. `TODOS.md` marks the parent "live golden-oracle acceptance
evaluation" item `[x]` despite recall and size both missing their Q1 gates — this is consistent
with the plan's own criterion 2 (`items/005-plan.md` Step 6, RD-1 branch 1: "an honestly-recorded
below-target `combined` ... is a PASS" for the acceptance-item-as-proof-task, not a claim that the
underlying metrics passed) and the doc is explicit that recall/size still MISS. Not an inflated
claim. The new `object-type` per-axis-split follow-up correctly stays `[ ]` (not yet applied,
~4-6 leaf estimate stated honestly as insufficient to close the gap).

**Minor nit (language, not numeric):** the Q1 gates table in
`docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md` labels the Duplicates row
"**PASS** (trusted)". The bundle's `untrusted` flag is computed purely from the calibration
replay (recall-labeling agreement, 75%) and has no analogous computed trust flag for
`duplicateRate` — the "(trusted)" qualifier is editorial, not a value read from the bundle. The
dup-pair verdicts are produced by the same judge model whose calibration agreement is only 75%
(below the 90% trust threshold), so labeling duplicateRate "(trusted)" while labeling the
judge-half of recall "untrusted" in the same document is a slightly inconsistent confidence
framing — though the underlying fact (0/203 judged duplicate) is reported accurately, and the
"Recall — split numbers" section of the same doc does not repeat the "(trusted)" framing, just
states the fact plainly. Cosmetic; does not affect the PASS/MISS/MISS verdicts themselves.

## Test re-run (executed myself, not trusted from notes)

From the worktree root (`/Users/xuyin/Documents/Repository/qa-skills-worktrees/parity-recall-fix-005`),
Node 22 via nvm:

```
npm run test:vitest -- skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.mergeAware.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.phase5aRubric.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.test.mjs
```

Result: **5 files passed (5), 239 tests passed (239), 0 failed.** Breakdown:
`spineCoverageValidator.test.mjs` 34, `qaPlanValidators.phase5aRubric.test.mjs` 8,
`qaPlanValidators.mergeAware.test.mjs` 8, `noFeatureCoupling.test.mjs` 2 (untouched by this
branch — a pre-existing regression guard, confirmed not modified by
`git diff ... --name-only | grep noFeatureCoupling`), `qaPlanValidators.test.mjs` 187. The three
validator files sum to 187+8+8=203, matching the `239faf65` commit message's stated "Validator
suites 203/203" exactly — self-consistent with what notes claim, verified independently rather
than trusted.

## NUL-byte guard (3 doc files changed in `feacb9ac`)

```
0  TODOS.md
0  docs/2026-07-11-qa-plan-structural-coverage/items/001-implementation-summary.md
0  docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md
```
All clean.

## Scope check

`git status --short` in the worktree: clean (nothing uncommitted/unstaged). Confirmed neither
`drafts/inbox.md` nor the `qa-plan-orchestrator-workflow.html` (the two known operator-owned
uncommitted files visible in the MAIN checkout's git status) appear anywhere in
`git diff autodev/parity-recall-fix-feature...claude/parity-recall-fix-005 --name-only` — this
worktree's branch never touched them, as expected (worktrees are separate checkouts; the two
files' presence in the main checkout's status is unrelated to this branch).

## Diff hunks not covered by notes (incidental, accepted)

None outside the two nits above. Every changed line across `qaPlanValidators.mjs` and
`spineCoverageValidator.mjs` in the two fix commits traces to the specific defect narrative in
`items/005-notes.md`; the doc commit (`feacb9ac`) touches exactly the three files Step 8.3 of the
plan names (`TODOS.md`, `001-implementation-summary.md`, the new `ACCEPTANCE-RUN-2026-07-13.md`)
plus nothing else.

## Amendment SHA

None required. Two cosmetic nits noted above (the un-scoped `surfaceTokens.has(v)` shortcut, and
the "(trusted)" qualifier on `duplicateRate`) do not rise to the level of a drift-fix commit —
neither affects a PASS/FAIL verdict, a shipped number, or the real BCIN-8337 spine/bundle. Verdict
is PASS-WITH-NITS rather than plain PASS to keep both visible for a future pass.

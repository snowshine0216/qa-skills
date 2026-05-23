# Spec — Item 001: Resume idempotency for `source_evidence` appends

**Run:** 2026-05-22-xf-stage-a-cleanup
**Skill:** `qa-plan-gap-miner`
**Source issue:** [#212](https://github.com/xuyin_mstr/qa-skills/issues/212), first bullet under "qa-plan-gap-miner"
**Root-cause site:** `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` lines 53–81 (`for (const a of plan.appends) { ... }`)

---

## Goal

Make the `append_source_evidence` path of `applyGapFindingsToFs` idempotent under `--resume`. Today, re-applying the same `gap_findings.json` against an article that already received its evidence row pushes a second copy onto the `source_evidence` array and bumps `frontmatter.version` again — every resume corrupts the article further. After this fix, a resume of an unchanged input against an unchanged on-disk article must be a byte-identical no-op: no array growth, no version bump, no file write. The dedup decision lives entirely in the filesystem applier (`applyGapFindingsToFs.mjs`); the pure planner (`phase2Transformer.mjs`) and its return-shape are not touched.

---

## Acceptance criteria

All criteria are independently verifiable via the test file `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs` (new) unless noted.

- ~~**AC-1 (dedup composite key).** Inside the `for (const a of plan.appends)` loop in `applyGapFindingsToFs.mjs`, before constructing `sourceEvidence` (current line 71–73), the applier inspects the existing `frontmatter.source_evidence` array and searches for an entry where the existing entry is an object AND `existing.feature === a.sourceEvidenceEntry.feature` AND `existing.plan_file === a.sourceEvidenceEntry.plan_file`. If exactly such an entry exists AND a deep-equality check (`JSON.stringify(existing) === JSON.stringify(a.sourceEvidenceEntry)` is the acceptable implementation) returns true, the append is a no-op: no array growth, no version bump, no `writeFileSync`. Test fixture: pre-seed an article with a matching object entry, run `applyGapFindingsToFs` with a `gap_findings.json` whose finding produces the same entry, assert the file's bytes are unchanged.~~
  _Superseded by AC-1' (see Resolved decisions Q1): articles round-trip object entries as opaque strings under the current YAML subset, so the dedup must compare serialized strings, not parsed objects._

- **AC-1' (dedup via serialized-form match).** Inside the `for (const a of plan.appends)` loop, before constructing `sourceEvidence`, the applier computes the serialized form of `a.sourceEvidenceEntry` using the same array-element serialization rules `articleFrontmatter.serialize` would apply (i.e. `String(item)` with conditional quoting via `needsQuoting`). It then compares this serialized candidate against each existing entry of `frontmatter.source_evidence` (every existing entry is a string post-parse). If any existing entry string-equals the serialized candidate, the append is a no-op: no array growth, no version bump, no `writeFileSync`. Test fixture: pre-seed an article whose `source_evidence` array contains the byte-identical string that the candidate would serialize to, run `applyGapFindingsToFs`, assert the file's bytes are unchanged.

- **AC-2 (idempotent re-apply).** Running `applyGapFindingsToFs` twice in succession with the same `findingsPath`, `existing`, and `repoRoot` arguments must leave every appended-to article byte-identical after the second run versus after the first. The second run's `summary.md` is allowed to differ in `runId`/timestamp fields but the on-disk article bytes (frontmatter + body) MUST NOT change. Verified by reading the file before and after the second invocation.

- **AC-3 (no-op preserves `successCount` accounting).** A no-op append (AC-1) counts toward the "successful application" tally, so the existing exit-1 guard at lines 95–99 (`if (totalEntries > 0 && successCount === 0)`) does NOT fire for a resume where every append was already applied previously. The implementation may either (a) increment `successCount` on a no-op skip, or (b) introduce a parallel `alreadyAppliedCount` and adjust the exit guard to `totalEntries > 0 && (successCount + alreadyAppliedCount) === 0`. Either is acceptable; option (a) is simpler.

- ~~**AC-4 (conflict surface — same key, different content).** If the existing array contains an entry where `existing.feature` and `existing.plan_file` match `a.sourceEvidenceEntry` but the entry is NOT deep-equal (e.g., `gap_observation` or `defect_keys` differ), the applier emits a single `console.warn` line that names the `patternId`, the conflicting `feature`+`plan_file`, and reports "evidence entry differs from existing row with the same (feature, plan_file)". The append is skipped (no write, no version bump). The skipped entry counts as a no-op for AC-3 purposes. Test fixture: pre-seed with `{ feature: 'X-2', plan_file: 'p', defect_keys: ['D-2'], gap_observation: 'OLD' }`, feed a finding with `gap_observation: 'NEW'`, assert no write, assert one warn.~~
  _Superseded by AC-4' (see Resolved decisions Q2): existing entries are opaque strings, so "same key, different content" must be detected by best-effort substring scan rather than parsed-object field comparison._

- **AC-4' (conflict surface — best-effort substring scan).** After AC-1' fails to find an exact serialized-string match, the applier performs a best-effort secondary scan: it extracts the `feature=...` and `plan_file=...` tokens from the candidate's *unserialized* object (`a.sourceEvidenceEntry.feature`, `a.sourceEvidenceEntry.plan_file`) and searches the existing string entries for any that contain both substrings (e.g. `"feature=X-2"` and `"plan_file=p"`, exact substring match, case-sensitive). If exactly one such entry exists and it did NOT match in AC-1', the applier emits a single `console.warn` line naming the `patternId`, the candidate's `feature`+`plan_file`, and reports "evidence entry differs from existing row with the same (feature, plan_file)". The append is skipped (no write, no version bump). The skipped entry counts as a no-op for AC-3. If the candidate's `feature` or `plan_file` is empty/undefined, the secondary scan is skipped and a normal append proceeds. Test fixture: pre-seed with the serialized string for `{ feature: 'X-2', plan_file: 'p', defect_keys: ['D-2'], gap_observation: 'OLD' }`, feed a finding with `gap_observation: 'NEW'`, assert no write and one warn.

- ~~**AC-5 (inline-string entries opaque).** Entries in the existing `frontmatter.source_evidence` array that are NOT objects (strings, numbers, null) are skipped by the dedup search. They are neither parsed nor matched. An article whose `source_evidence` contains only an inline-string template entry plus an incoming object-shaped append from the gap-miner produces a normal append (the array ends up with both the original string and the new object); a subsequent resume sees the object entry and no-ops. Test fixture: pre-seed with `['<feature_key>: <plan_file_path>; defects=[<DEF-1>]; gap=...']`, run once, assert the array is `[<string>, <object>]` and version is 2; run again, assert no change.~~
  _Superseded by AC-5' (see Resolved decisions Q3): all entries are strings post-parse, so the object-vs-string distinction is moot. Inline-template strings are simply strings that fail the AC-1'/AC-4' substring scans and therefore never participate in dedup; they coexist with gap-miner-emitted serialized strings._

- **AC-5' (template-string coexistence).** Entries in the existing `source_evidence` array that do NOT contain both a `feature=...` and `plan_file=...` substring (e.g. human-authored inline-template entries that use different field syntax) are skipped by both AC-1' (no exact match) and AC-4' (substring scan misses), so they are inert wrt dedup. A first run against such an article appends the gap-miner's serialized string alongside the template; a second run hits AC-1' (exact string match) and no-ops. Test fixture: pre-seed `source_evidence: ['<feature_key>: <plan_file_path>; defects=[<DEF-1>]; gap=...']`, run once, assert the array length is 2 and version is 2; run again, assert no change to bytes.

- **AC-6 (multiple appends for same `pattern_id` in one run).** If `plan.appends` contains two entries with the same target path (same `pattern_id`), the second iteration of the loop reads the article fresh from disk (the existing `readFileSync(absPath, 'utf8')` on line 64 already does this), sees the first iteration's just-written entry, and dedups against it via AC-1. The first entry writes; the second is a no-op. Test fixture: construct a plan with two appends to the same path with byte-identical `sourceEvidenceEntry`, assert exactly one version bump and exactly one array growth across the run.

- **AC-7 (version bump only when array changes).** `frontmatter.version` is incremented if and only if `source_evidence` is mutated by this append. The mapping is 1:1: every appended object causes exactly one version bump; every no-op skip causes zero version bumps. No combined "bump once per article per run" optimization is required (and AC-6's read-from-disk pattern makes it naturally correct).

- **AC-8 (existing tests stay green).** The existing test files `applyGapFindingsToFs.boundary.test.mjs`, `applyGapFindingsToFs.dissent.test.mjs`, `phase2Transformer.test.mjs`, and `phase2Transformer.patternIdGuard.test.mjs` all pass unchanged after the fix. No test in these files is modified or deleted.

- **AC-9 (planner API unchanged).** The exported function signature `applyGapFindings(findings, existing, now, runId)` in `phase2Transformer.mjs` and its return shape (`{ writes, appends, errors }` with `appends[].sourceEvidenceEntry` carrying `{ feature, plan_file, defect_keys, gap_observation }`) are unchanged. All dedup logic lives in `applyGapFindingsToFs.mjs`.

---

## Non-goals

- **NOT retro-fixing existing duplicate `source_evidence` arrays on disk.** Articles corrupted by prior buggy runs keep their duplicate entries; this fix only stops adding new ones. A separate cleanup script (out of scope for this run) can be authored later if operator demand justifies it.
- **NOT changing the planner schema or `source_evidence_block` shape.** `phase2Transformer.mjs` is read-only for this item.
- **NOT touching the `write_new` path.** The `for (const w of plan.writes)` loop (lines 40–50) is out of scope. Atomic-write hardening of that path is item 002 in this run.
- **NOT parsing inline-string `source_evidence` entries to dedup against them.** Inline strings are opaque (see AC-5). Operators who hand-author articles with the inline template and want them deduplicated against gap-miner output should migrate the entry to object shape manually.
- **NOT making the dedup criterion configurable via env var.** One canonical behavior (composite key + deep-equal confirmation). YAGNI; revisit only on demonstrated need.
- **NOT merging or replacing entries on conflict (AC-4).** Conflicts warn and skip; the operator resolves.
- **NOT changing the `applyGapFindingsToFs.mjs` write style to atomic temp-file + rename.** That is item 002. Item 001 keeps the current `writeFileSync` semantics — the idempotency guarantee depends only on the dedup check, not on atomicity.

---

## Constraints

- **Test files must live under `skills/qa-plan-gap-miner/scripts/test/`** per repo convention (CLAUDE.md "Test Structure"). New file path: `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs`. Existing test files (`*.boundary.test.mjs`, `*.dissent.test.mjs`) stay separate and unmodified.
- **Pure-function discipline.** The dedup helper should be a pure function with the signature `classifyEvidenceAgainstExisting(existingArray: string[], candidateObject: {feature, plan_file, defect_keys, gap_observation}) -> { decision: 'append' | 'noop' | 'conflict', conflictIndex?: number }`. It takes the parsed string array, the candidate object (the helper internally serializes via the same rules as `articleFrontmatter.serialize`'s array-item path), returns a tagged decision; no I/O. Exporting is preferred for direct unit coverage. The earlier proposed signature `findDuplicateEvidenceIndex(existingArray, candidate) -> number` is superseded — a single index can't represent the noop/conflict distinction.
- **No mutation of arguments.** The existing `[...frontmatter.source_evidence, a.sourceEvidenceEntry]` spread pattern stays. The new code path returns a `do-nothing` decision rather than mutating in place.
- **`successCount` semantics consistent.** Either bump on no-op or introduce `alreadyAppliedCount` and adjust the exit-1 guard (see AC-3). Whichever is chosen, the rule "total operator-intended applications minus refusals = successCount + alreadyAppliedCount" must hold so a clean resume never trips the exit-1 path.
- **Bash-friendly observability.** The conflict warn at AC-4 goes to `console.warn` (stderr) — consistent with the existing refuse-reason warnings on lines 42, 55, 61, 67. Format: `Conflict for '<patternId>': existing source_evidence row with (feature='<feature>', plan_file='<plan_file>') has different content from incoming entry; skipping append.`
- **No new dependencies.** Implementation uses only what's already imported (`readFileSync`, `writeFileSync`, the frontmatter parser, etc.) plus standard JS array/object operations.
- **No changes to `summaryBuilder.mjs`.** The summary today lists emitted articles and refused entries; "no-op resume skips" are intentionally NOT surfaced in the summary (would be noise on every resume). A future enhancement can add a "previously applied" section if operator demand justifies it; that's outside this item.

---

## Open questions resolved during brainstorming

- **OQ-1: What is the dedup primary key?** → **Composite `(feature, plan_file)` with deep-equal as the equality confirmation.** Rationale: `defect_keys` is an array on the evidence row, not a singular `defect_key`, so MASTER-SPEC's "compare by defect_key" phrasing was loose. `(feature, plan_file)` is the natural identity for "this evidence row came from this plan in this feature." `feature` alone is too coarse (one feature can legitimately produce evidence from two different plan files across resumes/iterations). The deep-equal step downgrades a key-match-only result to a conflict (AC-4) rather than silently swallowing operator edits.

- **OQ-2: What if the dedup key matches but other fields differ?** → **Warn and skip (AC-4).** Auto-replacing risks losing operator hand-edits to the on-disk article; auto-merging `defect_keys` arrays adds complexity beyond the issue's scope. The conservative path keeps existing data intact and surfaces the conflict for the operator. The realistic trigger is operator-edited `gap_findings.json` between runs — not the resume case the bug is about.

- **OQ-3: How to handle inline-string source_evidence entries from human-authored templates?** → **Treat as opaque (AC-5).** The gap-miner writer emits object-shaped entries; the human template uses an inline string. Parsing strings requires a regex contract that doesn't exist anywhere in the codebase. The dedup search skips non-object entries entirely. The realistic interaction (template entry + gap-miner object entry coexist in the array) works correctly: the second resume sees the object entry and no-ops.

- **OQ-4: Skip the entire write on no-op, or just the array push?** → **Skip the entire write, including the version bump and `writeFileSync`** (AC-2, AC-7). This is the "spirit of idempotent" answer — `git status` after a resume of an already-applied finding is clean. Bumping version without changing content would also defeat the byte-identical-resume property the MASTER-SPEC names.

- **OQ-5: Retroactively dedup existing on-disk arrays?** → **No, confirmed non-goal.** MASTER-SPEC explicit. Forward-fix only. Pre-existing dupes are an operator-cleanup concern.

- **OQ-6: Two appends to same `pattern_id` in one run?** → **Handled by re-reading from disk each iteration** (AC-6). The existing `readFileSync(absPath, 'utf8')` on line 64 already reads fresh per iteration; the first append writes, the second reads the written state, dedup hits, no-op. No in-memory cross-iteration cache is needed. Whether the planner can produce this is unclear from the schema alone but it's cheap to be robust.

- **OQ-7: Env-var-controlled dedup mode?** → **No.** YAGNI. One behavior, well-documented, easy to reason about. Add configurability only on demonstrated need.

- **OQ-8: Does `successCount` need adjustment so a clean resume doesn't trip exit-1?** → **Yes** (AC-3). A run where every append is a no-op-skip would otherwise have `successCount === 0` and `totalEntries > 0`, exiting 1. Either bump `successCount` on no-op OR add `alreadyAppliedCount` and amend the guard. Implementation discretion; the simpler option is fine.

---

## Resolved decisions

(From the grill session on 2026-05-22. Auto-accepted recommended answers; no live operator in the loop.)

- **Q1 (load-bearing): Can `articleFrontmatter.parse` return object-shaped `source_evidence` entries, given the YAML subset it supports?**
  A: **No.** `parseValue` for an inline array splits on `,` and calls `unquote` per item — every element is treated as a scalar string. An object entry written by today's append path would serialize as `"[object Object]"` and re-parse as that literal string. Therefore AC-1's premise ("existing entry is an object") never holds on a round-tripped article. Dedup must compare *serialized strings*, not parsed objects.
  Rationale: forced by the existing parser/serializer; spec forbids changing those modules.
  Doc impact: superseded AC-1 → AC-1' inline in this file; CONTEXT.md updated with a `**Source evidence**` term explaining the round-trip behavior so future readers don't repeat the mistake.

- **Q2: With existing entries opaque strings, how does AC-4's "same key, different content" conflict get detected?**
  A: **Best-effort substring scan** on the existing strings for `feature=<...>` and `plan_file=<...>` matching the candidate's fields. If the strings differ but both substrings are present, warn-and-skip. If the candidate's `feature`/`plan_file` are empty/undefined, skip the secondary scan entirely (append normally).
  Rationale: conservative — keep operator hand-edits intact; surface the conflict; avoid implementing a JSON-in-YAML parser just for this.
  Doc impact: superseded AC-4 → AC-4' inline.

- **Q3: How do inline-template strings (human-authored) coexist with gap-miner-emitted serialized strings, now that everything is a string?**
  A: **Treat as inert.** Inline-template entries lack the `feature=`/`plan_file=` substring shape, so they fall through AC-1' (no exact match) and AC-4' (substring miss); the append proceeds. On the next resume, the gap-miner-emitted string is itself in the array, AC-1' hits, no-op.
  Rationale: simplest behavior consistent with existing data; matches OQ-3.
  Doc impact: superseded AC-5 → AC-5' inline.

- **Q4: Should the dedup helper signature be `findDuplicateEvidenceIndex -> number` or something richer?**
  A: **Richer:** `classifyEvidenceAgainstExisting(existingArray, candidateObject) -> { decision: 'append' | 'noop' | 'conflict', conflictIndex? }`. A single index cannot encode the noop-vs-conflict distinction needed for the `console.warn` path.
  Rationale: API needs to express three outcomes (append, exact-match-noop, key-match-conflict).
  Doc impact: Constraints bullet revised inline.

- **Q5: Should CONTEXT.md gain a `**Source evidence**` term?**
  A: **Yes.** The term is referenced across the gap-miner pipeline (`source_evidence_block`, `append_source_evidence`, `frontmatter.source_evidence`) and the round-trip-as-string behavior is non-obvious and load-bearing. Bar is met.
  Rationale: future authors and the auditor pipeline will need to know entries are opaque strings on disk; the term is genuinely project-specific (not generic).
  Doc impact: CONTEXT.md term added.

- **Q6: Should CONTEXT.md gain an `**Append idempotency**` term?**
  A: **No.** Idempotency is a generic programming concept; the bar is "specific to this project's context." Skip.
  Rationale: CONTEXT.md is a glossary, not a spec.
  Doc impact: none.

- **Q7: ADR for the warn-and-skip dedup-conflict policy?**
  A: **No.** Hard-to-reverse: NO — flipping to merge or replace later is mechanical and harmless to existing data. Surprising: borderline. Trade-off: small. Fails three-of-three.
  Rationale: a single `console.warn` branch is not architectural shape.
  Doc impact: none.

- **Q8: ADR for "dedup compares serialized form, not parsed object"?**
  A: **No.** Hard-to-reverse: NO — would flip back the day the YAML serializer learns objects. Surprising: YES. Trade-off: not a real one (parser limitation forces it). Fails three-of-three (and CONTEXT.md `**Source evidence**` term covers the surprise).
  Rationale: borderline surprise but no real alternative existed within the spec's constraints.
  Doc impact: none.

- **Q9: ADR for the "no retro-cleanup of existing duplicates" decision?**
  A: **No.** Already documented as a non-goal in this spec; trivially reversible (write a cleanup script later). Fails three-of-three.
  Rationale: non-goal documentation in the spec is the right home.
  Doc impact: none.

- **Q10: `successCount` accounting — bump on no-op or add a parallel `alreadyAppliedCount`?**
  A: **Bump `successCount` on no-op (AC-3 option a).** Simpler, no exit-guard change.
  Rationale: spec already permits this; simpler wins absent a counter-argument.
  Doc impact: none — AC-3 already lists this as acceptable.

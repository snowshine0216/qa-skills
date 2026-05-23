# MASTER SPEC — PR #211 follow-up cleanup (XF augmentation Stage A)

**Mode:** backlog
**Source:** [Issue #212](https://github.com/xuyin_mstr/qa-skills/issues/212) — 17 individual fix items grouped by skill, with a 5-tier priority order recommended by the issue author.
**Decomposition decision:** 5 items, one per priority tier (matches issue's own grouping; consistent with PR #204's 16→6 compression style).
**Goal of the run:** retire the issue's checklist *before* Stage D flips `FQPO_XF_AUDIT_ENABLED=true` by default. None of these block PR #211; all are correctness / robustness / silent-error fixes.

---

## IN-scope items (5)

### 001 — Resume idempotency: `source_evidence` array no longer doubles on re-apply
- **Skill:** `qa-plan-gap-miner`
- **Root cause site:** `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs:53-56`
- **Symptom:** On `--resume`, the per-article `source_evidence` array grows unboundedly because the appender pushes without checking for a prior entry by `defect_key` (or deep-equal). The article's `version` field increments on every resume too.
- **Fix shape:** Dedupe before appending — compare by `defect_key` (primary) and fall back to a deep-equal on the evidence object. Skip the version bump when the append is a no-op.
- **Why first:** highest user impact — data corruption on operator re-runs is the only item in the issue with that class of consequence.

### 002 — Atomic writes for source-of-truth JSON and Markdown artifacts
- **Skills affected:** `qa-plan-orchestrator` AND `qa-plan-gap-miner`
- **Sites:**
  - `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs:116,121,145,150,152` — `xf_audit.json` + `xf_audit_summary.json`
  - `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs:76,79,80` — both JSONs again
  - `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs:87-89` — sequencing of state mutation vs writes (see sub-bullet below)
  - `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs:32,60` — new + appended article writes
- **Fix shape:** introduce a shared `writeJsonAtomic(path, value)` helper (temp file in same directory + `fs.rename`); convert each write site. For Phase 5b's `latest_draft_path` mutation: do all artifact writes before mutating `ctx.state` (so a partial failure does not leave state pointing at a reconciled draft whose backing `xf_audit.json` is pre-reconciliation).
- **Why second:** crash-during-write corruption affects `--resume` semantics, which the gap-miner work in item 001 also depends on.

### 003 — `safeReservoirRetrieve` no longer silently swallows errors
- **Skill:** `qa-plan-orchestrator`
- **Root cause site:** `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs:162-176`
- **Symptom:** Network timeout, malformed wiki article, and programming bug all collapse into a `status: 'unavailable'` path that writes an empty `xf_audit.json` indistinguishable from "feature with zero matching patterns".
- **Fix shape:** Categorize the failure cause (timeout, parse_error, programming_error) and surface it on stderr by default. Provide an explicit opt-in env var (`FQPO_XF_RESERVOIR_OPTIONAL=1`) to keep current "treat as unavailable" behavior. Update the `xf_audit.json` schema or summary line so the consumer can tell "no patterns matched" apart from "retrieval failed".
- **Why third:** must land before Stage D flips default-on; silent fallback would mask real outages.

### 004 — `content_hash` invariant verification (one-shot grep work + minor safeguard)
- **Skill:** `strategy-knowledge`
- **Sites:**
  - `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs:74` — post-PR coerces non-canonical `type:` values to subdir name; pre-PR passed them through. Risk: pre-existing article with a typo in `type:` would now produce a different catalog hash.
  - `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs:28` — `_*.md` filter is silently load-bearing; any past `_index.md`/`_draft.md` inside `domain/` or `operational/` would disappear from the catalog and shift the hash.
- **Fix shape:** the bulk of this item is **verification work** (grep the repo to confirm no real article triggers the soft break); the structural fix is a one-line guard added only if the grep finds anything affected. Capture both the grep evidence and the fix (if any) in the item's drift+verify artifacts.
- **Why fourth:** the priority order calls this out as "needs a one-shot grep" — primarily an evidence-gathering item with a small contingent fix.

### 005 — Remaining silent-error & CLI-validation tightening (bundled across all 3 skills)
- **Skills affected:** `qa-plan-orchestrator`, `qa-plan-gap-miner`, `strategy-knowledge`
- **Sub-items rolled into this item (11 total — bundled because each is < 15 LOC and the cumulative review/test/PR cost would dominate the per-item work):**

  | # | Site | Fix shape |
  | -- | ---- | --------- |
  | a | `qpo` `runPhase5bReconciliation.mjs:87-89` (state-mutation sequencing) | Already covered in item 002; cross-referenced. |
  | b | `qpo` `runPhase5bReconciliation.mjs:120` (malformed JSONL silently dropped) | Log the corrupted line once per run; track count in summary. |
  | c | `qpo` `buildXfAuditorPrompt.mjs:98` (prompt-injection surface via raw `draftMarkdown`) | Switch the JSON-fenced blocks to a longer fence (` ```` `) or add unambiguous sentinels around `draftMarkdown`. Low real-world risk; minor hardening. |
  | d | `gap-miner` `runPhase.mjs:112-116` (missing `gap_findings.json` silently no-ops) | Assert presence when phase1 is complete; exit non-zero with a clear message. |
  | e | `gap-miner` `applyGapFindingsToFs.mjs:50-52` (unparseable frontmatter silently skipped) | Record skipped paths into `plan.errors` AND surface in `summary.md`. |
  | f | `gap-miner` `dispatchGapAnalyzer.mjs:42-44` (`existsSafe` masks non-ENOENT) | Log the failure path on non-ENOENT so misconfigured permissions don't silently degrade prompts. |
  | g | `gap-miner` `runPhase.mjs:46` (`--backfill` validation rejects `--`-prefixed paths) | Change "next token starts with `--`" check to "next token absent". |
  | h | `gap-miner` `forbiddenTokenScanner.mjs:21,29` (sigil semantics footgun) | Document the redundancy OR move `.toLowerCase()` after `compileToken` so the inert `toLowerCase` on sigil tokens isn't a footgun. |
  | i | `strategy-knowledge` `cmd-retrieve.mjs:107` (`--include-universal` silent no-op without `--type cross_functional`) | Reject the combo (exit 2) or warn loudly. |
  | j | `strategy-knowledge` `cmd-retrieve.mjs:90` (`--limit 0` swallowed by `\|\| 5`) | Apply the same validation pattern used by `--min-overlap` at 92-102. |
  | k | `strategy-knowledge` `expectValue.mjs:24` (empty-string values accepted) | Reject `next === ''` so `--query ''` produces a clear diagnostic. |

- **Fix shape (overall):** one PR; one spec; one plan; one branch; one test per sub-item; review treats each sub-item as a separate finding lane.
- **Why fifth (bundled):** "cumulative readability + ops-friendliness wins" per the issue — no single sub-item warrants its own PR/QA/review pass.

---

## OUT-of-scope items

See [SKIPPED.md](SKIPPED.md) for full reasoning. The issue itself explicitly out-scopes:
- Stages B / C / D (separate PRs / human-driven work)
- Inline `[XF-<id>]` tagging of `ALREADY_COVERED` scenarios (deferred per item 004 scope in PR #211)
- Cross-cut bullet reconciliation after Phase 5b (deferred per item 005 OQ-6 in PR #211)

No additional items were added to OUT — every checklist row in issue #212 is in one of the 5 IN items above.

---

## Item ordering rationale

Order matches the priority list in the issue verbatim (1 → 5). Item 001 (resume idempotency) and item 002 (atomic writes) share a touch point in `applyGapFindingsToFs.mjs`; item 001 lands first because it changes the append logic, then item 002 wraps that append in atomic writes. Item 005 sub-bullet (a) cross-references item 002 to avoid double-fixing.

## Acceptance for the whole run

- All 5 items merge into `autodev/xf-stage-a-cleanup-feature`.
- Issue #212 checklist: 17/17 items addressed across the 5 PRs (5 explicitly + 11 inside item 005 + 1 cross-reference).
- Aggregate test counts (vitest): no regression vs the pre-run baseline; new tests cover each new behavior.
- Documentation: ADRs / CONTEXT.md updates only if the per-item grill flags a gap.
- Feature branch left open at end of run for user to PR into `main`.

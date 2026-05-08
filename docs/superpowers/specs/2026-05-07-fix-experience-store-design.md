# Fix Experience Store — design

**Date:** 2026-05-07
**Owner:** fix-script-failure / fix-batch maintainers
**Status:** Draft (pending implementation plan)
**Source material:** `output/ci-batch-report/11.6.0500.0153-20260507T030714/fix-batch-problems-and-suggestions.md`

---

## 1. Problem

A fix-batch session over six failing WDIO TCs produced fifteen numbered improvement suggestions (S1–S15). Most of them are *heuristics* — patterns the planner should recognize next time, signals the verify step should emit, iteration short-circuits that would save 5+ minutes per stuck TC. Today the only place this kind of knowledge lives is `skills/fix-script-failure/references/fix-rubrics.md`, a hand-edited static markdown file. There is also `references/fix-learnings.jsonl`, but every entry is `_enriched: false` and no consumer reads it — it is dead infrastructure.

If we encode S1–S15 by hand-editing rubrics and prompts now, the next fix-batch session that produces another fifteen suggestions starts the same cycle over. The fix-script-failure pipeline does not currently *learn* — each session begins ignorant of prior sessions.

## 2. Goals

- Capture experience from each fix-script-failure run as durable, file-based knowledge.
- Surface relevant prior experience to `wdio-fix-planner`, `wdio-verify`, and the iteration loop at runtime.
- Replace the dead `fix-learnings.jsonl` with a real read/write loop.
- Make the system inspectable — entries are markdown on disk, retrieval is a small Node script, no DB, no embeddings.
- Provide a quantitative way to tell whether the store is helping (hit-rate-vs-success metric).

## 3. Non-goals

- **Not** a general-purpose memory or RAG system. Scope is fix-script-failure only.
- **Not** a replacement for the static `fix-rubrics.md` decision tree (high-level guidance stays static).
- **Not** an automation for the four follow-up code fixes from S1/S4/S7/S11 — those are listed as out-of-scope action items in §11.
- **Not** a migration of any existing JSONL data — the current file is noise; we delete it.

## 4. Architecture

### 4.1 Storage layout

Skill-local under `skills/fix-script-failure/learnings/`:

```
learnings/
├── index.json                  # auto-rebuilt; flat array of entry metadata for fast lookup
├── config.json                 # tunables: dedup thresholds, top-K, score weights
├── patterns/                   # actionable knowledge — one file per recognized failure pattern
│   ├── non-determinism/
│   ├── dnd/
│   ├── click-resolution/
│   ├── data-format/
│   ├── producer-bugs/
│   └── workflow/
└── cases/                      # raw experience — one file per fix run, append-only
```

Each `patterns/<category>/<slug>.md` file:

```yaml
---
id: non-determinism/value-swap-flip
category: non-determinism
layer: planner-heuristic        # producer-bug | verify-signal | planner-heuristic | spec-fix | repo-infra | workflow
error_signatures:               # substrings the retriever scores against errorMsg
  - "getGridCellTextByPos"
  - "Expected '$"
spec_globs:                     # optional path filter
  - "**/reportEditor/**"
verify_signal: NONDETERMINISTIC_VALUE_FLIP   # optional; emitted by wdio-verify upgrade
severity: spec-fixable          # spec-fixable | structural | infra-only
confidence: 0.9
hits: 3
linked_cases:
  - 2026-05-07__TC86187
created_at: 2026-05-07
updated_at: 2026-05-07
---

# Symptom
Position-based grid assertions where the actual value is itself a valid date/number
and the actual<→expected swap flips between CI and local runs.

# Strategy
Insert an explicit `sortAscendingRowsDropZoneForAttribute` on a low-cardinality
attribute (e.g. Customer Birth Date) before the first assertion, then derive
expected values from the now-stable row 1.

# Known limitations
Does not help when the test exercises sort itself (TC85322-style) — six different
sort operations cannot all be stabilized by a single ascending sort.

# Example fix
Commit `e06b39e` on `fix/batch-20260507`.
```

Each `cases/<YYYY-MM-DD>__<TC>__<status>__<commit_sha7>.md` file is the raw record of a single fix run: error message, planner output, applied diff, verify outcome, link back to whichever pattern matched. Filename is deterministic — same inputs overwrite, no duplicates.

`index.json` is the lookup target for retrieval. Schema:

```json
{
  "patterns": [
    {
      "id": "non-determinism/value-swap-flip",
      "file": "patterns/non-determinism/value-swap-flip.md",
      "category": "non-determinism",
      "layer": "planner-heuristic",
      "tags": ["grid", "position-based"],
      "error_signatures": ["getGridCellTextByPos", "Expected '$"],
      "spec_globs": ["**/reportEditor/**"],
      "severity": "spec-fixable",
      "confidence": 0.9,
      "hits": 3,
      "verify_signal": "NONDETERMINISTIC_VALUE_FLIP"
    }
  ],
  "generated_at": "2026-05-07T12:00:00Z"
}
```

`config.json`:

```json
{
  "retrieval": { "top_k": 5, "min_score": 0.2, "spec_glob_bonus": 0.15 },
  "dedup": { "pattern_match_threshold": 0.6, "compaction_merge_threshold": 0.8 }
}
```

#### `index.json` rebuild policy

The index is a derived file. It must be in sync with `patterns/` at every retrieval call but does not need to be in sync at every other moment.

| Trigger | Action |
|---|---|
| `bin/learnings-search` invoked (any mode) | Stat the newest mtime under `patterns/**/*.md`. If `index.json` is older → rebuild before serving. (~200 stats, microseconds — acceptable on the planner hot path) |
| `bin/learnings-save` finishes a write | Eager rebuild at end. Cheap, and means the next read skips the lazy check |
| Operator runs `bin/learnings-reindex` | Force rebuild. Used for debugging or after a `git pull` brings in many entries |
| Human edits a `patterns/*.md` directly | No action needed — the next `learnings-search` notices mtime drift and rebuilds lazily |

The lazy-on-read mechanism makes the system tolerant of any code path that mutates `patterns/` without going through `learnings-save`, including direct human edits and merges from other branches.

### 4.2 Retrieval — three hooks

| Hook | Where | Input | Output | Used for |
|---|---|---|---|---|
| **Pre-planner** | `scripts/orchestrate.sh` before `runSubagent` for `wdio-fix-planner` | `errorMsg`, `specFile`, iteration history | Top-K (default 5) pattern entries as JSON | Inlined into planner prompt as "Relevant prior experience" block |
| **Verify-side classify** | `scripts/phase4.sh` post-processor | Raw verify FAIL output | `verify_signal` string (e.g. `INFRA_DND_BROKEN`) or empty | Upgrades generic `FAIL` into a specific signal |
| **Iteration short-circuit** | `scripts/phase4.sh` after FAIL on iteration > 0 | Matched pattern's `severity` field | Boolean (stop looping?) | If `severity == structural`, skip remaining iterations and mark `manual_review_needed` |

A single binary serves all three: `bin/learnings-search [--mode=plan|verify|short-circuit] --error-msg="..." --spec-file="..." --iteration=N`. Output is JSON on stdout. ~50 lines of Node, no dependencies beyond the standard library.

**Scoring** is grep-based: for each pattern, count how many of its `error_signatures` substrings appear in the input `errorMsg`, divide by the total count of signatures in that pattern (so the score sits in `[0, 1]`), add `spec_glob_bonus` if `specFile` matches any `spec_globs`. Sort descending, return top-K above `min_score`. No embeddings, no learning-to-rank — the corpus is small (target <200 entries) and the failure messages are mechanical English; substring overlap is sufficient.

### 4.3 Save — five triggers

The orchestrator (`scripts/orchestrate.sh`) calls `bin/learnings-save` at well-defined points:

| Event | Trigger location | What gets written |
|---|---|---|
| PASS after iteration > 0 | end of phase4 loop | New `cases/*.md`. Pattern: bump `hits++` on matched pattern, or auto-draft new `patterns/*.md` stub if no match (subject to dedup) |
| PASS at iteration 0, confidence ≥ 0.85 | end of phase4 loop | New `cases/*.md` only. If a pattern was matched at retrieval time, `hits++` on it. **Never auto-draft a new pattern at iter-0** even when no match — this is the no-spam rule (a trivial first-shot fix is not new knowledge) |
| FAIL with `manual_review_needed` | end of phase4 loop after short-circuit or max iterations | New `cases/*.md` flagged `outcome: structural-fail`. Set/update matched pattern's `severity: structural` |
| Verify upgrades FAIL → known signal | within phase4 post-processor | Bump `hits++` on the pattern whose `verify_signal` matched. No new file. |
| Human-authored seed | manual `git add` of new `patterns/*.md` | Operator writes pattern file directly. No reindex call required — the next `learnings-search` rebuilds `index.json` lazily on mtime drift (see §4.1 rebuild policy). This is the bootstrap mechanism for S2–S15. |

**Auto-drafted pattern stubs** are intentionally rough: filled with placeholders for `category` (best-guess from error message keywords), an empty `Strategy` body, the diff that worked as `Example fix`. The next operator pass polishes them. The system never blocks on a polished pattern — a rough stub is still queryable.

### 4.4 De-duplication — two levels + compaction

| Level | When | Logic |
|---|---|---|
| **Pattern-level (write-time)** | About to auto-draft a new pattern | Compute new fingerprint's signature overlap against every entry in `index.json`. If best score ≥ `dedup.pattern_match_threshold` (default 0.6) → no new file; bump `hits` on that pattern, link case to it |
| **Case-level (filename)** | About to write a new case file | Filename is `<date>__<TC>__<status>__<commit_sha7>.md`. Same inputs → same filename → idempotent overwrite. No accidental duplicates from re-runs |
| **Compaction (manual)** | Operator runs `bin/learnings-compact` | Detects pairs of patterns whose signatures overlap ≥ `dedup.compaction_merge_threshold` (default 0.8). Prints a merge-suggestion report (which to keep, which to fold). **Never auto-merges** — operator decides |

Thresholds are in `config.json`, not hard-coded.

## 5. Integration surface

### 5.1 Files that change

| File | Change |
|---|---|
| `skills/fix-script-failure/scripts/orchestrate.sh` | Calls `bin/learnings-search --mode=plan` before invoking `wdio-fix-planner`; calls `bin/learnings-save` at end of phase4 loop |
| `skills/fix-script-failure/scripts/phase4.sh` | Calls `bin/learnings-search --mode=verify` to upgrade FAIL signal; calls `--mode=short-circuit` after FAIL on iteration > 0 |
| `skills/fix-script-failure/scripts/update_progress.sh` | Remove the line that appends to `fix-learnings.jsonl` |
| `.claude/agents/wdio-fix-planner.agent.md` | Update prompt to expect a "Relevant prior experience" block alongside `fix-rubrics.md` |
| `.claude/agents/wdio-verify.agent.md` | Update output spec to permit signals from a configured set rather than a fixed enum |

### 5.2 Files that are added

```
skills/fix-script-failure/
├── bin/
│   ├── learnings-search          # node script, retrieval (3 modes)
│   ├── learnings-save            # node script, save (5 triggers)
│   ├── learnings-reindex         # rebuilds index.json from disk
│   ├── learnings-compact         # merge-suggestion report (manual)
│   ├── learnings-stats           # operational metrics CLI
│   └── learnings-replay          # eval against a progress.json
├── lib/
│   ├── learnings/
│   │   ├── score.mjs             # pure: signature overlap scoring
│   │   ├── dedup.mjs             # pure: pattern dedup logic
│   │   ├── index.mjs             # I/O: read/write index.json
│   │   ├── pattern.mjs           # I/O: read/write pattern markdown + frontmatter
│   │   └── case.mjs              # I/O: write case markdown
│   └── learnings/tests/          # unit + integration tests
└── learnings/                    # the store itself (described in §4.1)
```

### 5.3 Files that are deleted

- `skills/fix-script-failure/references/fix-learnings.jsonl` — dead file, replaced by `learnings/cases/`.

### 5.4 What does **not** change

- `skills/fix-script-failure/references/fix-rubrics.md` stays as the high-level decision tree. Patterns live alongside it, not inside it.
- The phase 1 / phase 2 / phase 3 contracts remain unchanged. Only orchestrate.sh and phase4.sh gain calls into `bin/learnings-*`.

## 6. Seed corpus — encoding S1–S15

Of the 15 suggestions from the source session, **nine become `patterns/*.md` seed entries** and **four are out-of-scope code follow-ups**. (S2 and S3 fold into one pattern; S5 and S6 fold into one pattern. S10 captures the multi-cell variant of the same non-determinism family. S11 has two halves — the *recognition / short-circuit* half is covered by S10's pattern; the *harness flag* half is the out-of-scope follow-up.)

| Suggestion(s) | Becomes | Path / action |
|---|---|---|
| **S2, S3** | One pattern | `patterns/non-determinism/value-swap-flip.md` (verify_signal: `NONDETERMINISTIC_VALUE_FLIP`, severity: spec-fixable) |
| **S10** + recognition half of **S11** | One pattern | `patterns/non-determinism/dataset-flip-multi-cell.md` (verify_signal: `NONDETERMINISTIC_DATASET_FLIP`, severity: structural) |
| **S5, S6** | One pattern | `patterns/dnd/move-target-out-of-bounds.md` (verify_signal: `INFRA_DND_BROKEN`) |
| **S8** | One pattern | `patterns/data-format/set-equality-vs-order.md` |
| **S9** | One pattern | `patterns/data-format/submenu-label-inconsistency.md` |
| **S12** | One pattern | `patterns/click-resolution/wrapper-vs-icon-react.md` |
| **S13** | One pattern | `patterns/workflow/cross-spec-fix-separate-pr.md` |
| **S14** | One pattern | `patterns/click-resolution/format-panel-context.md` |
| **S15** | One pattern | `patterns/workflow/group-related-tcs.md` |
| **S1** | Out-of-scope code fix | Producer bug in `ci-batch-report` — `JSON.stringify` the `locatorSnippet` field. Tracked separately. |
| **S4** | Out-of-scope code fix | Modify orchestrate.sh / phase4.sh to set retry count to 1 when iteration > 0. Tracked separately. |
| **S7** | Out-of-scope code fix | `pageObjects/base/BasePage.js` patch in web-dossier — use `getBoundingClientRect()` for DnD coord calc. Tracked separately (different repo). |
| **S11** (harness-flag half) | Out-of-scope feature | `dataset_pin` harness flag for cold-cache / pinned-dataset semantics. Larger feature, separate design (see §11). |

## 7. Evaluation

Three layers, all live under `skills/fix-script-failure/scripts/test/` and `bin/`.

### 7.1 Unit and contract tests

- **`lib/learnings/tests/score.test.mjs`** — pure function tests for signature overlap scoring with known fixtures.
- **`lib/learnings/tests/dedup.test.mjs`** — pure function tests for pattern-level dedup at various thresholds.
- **`scripts/test/learnings-search.test.mjs`** — fixture file `tests/fixtures/learnings-recall.json` with the 9 seed patterns and ~20 representative `errorMsg` inputs. Asserts top-K contains the expected pattern ID.
- **`scripts/test/learnings-save.test.mjs`** — given mock phase4 outputs (PASS iter-0 trivial, PASS iter-2 novel, FAIL structural), asserts (a) the right files exist on disk afterward, (b) the no-spam rule holds (iter-0 trivial PASS does not create a new pattern), (c) dedup folds a near-duplicate into an existing pattern with `hits++`.

### 7.2 End-to-end replay

- **`bin/learnings-replay`** — accepts a `progress.json` path, runs `learnings-search` against each entry's `justification`, and asserts the seeded pattern surfaces. Used as a regression test that this session itself remains coverable as the seed corpus evolves.
- Wired into the test suite as `npm test` extension: `bin/learnings-replay output/ci-batch-report/11.6.0500.0153-20260507T030714/progress.json`.

### 7.3 Operational metrics — `bin/learnings-stats`

Single CLI that reads `learnings/` on disk and prints:

- Total patterns, total cases, growth per week.
- `hits` distribution (bucketed); flat distribution = retrieval is broken.
- Dead patterns (0 hits in 30 days) — candidates for prune.
- **Hit-rate-vs-success metric.** Of the last N case files: of cases where retrieval returned ≥1 pattern, fraction that ended in PASS; of cases where retrieval returned nothing, fraction that ended in PASS. The first should exceed the second; if not, the store is not helping.

This is the single number that answers "is the system actually working." Run it weekly or before any major refactor of the retrieval logic.

## 8. Failure modes and constraints

| Concern | Mitigation |
|---|---|
| Pattern files drift from `index.json` | Lazy mtime-based rebuild at every `learnings-search` call (see §4.1 rebuild policy); eager rebuild at end of every save; CI test asserts a fresh reindex matches the committed index |
| Auto-drafted pattern stubs accumulate as low-quality entries | `bin/learnings-stats` surfaces dead patterns; operator polishes or prunes during periodic reviews |
| Two operators race-write a pattern | Patterns are idempotent on `id`; cases use deterministic filenames; concurrent writes converge. No locking needed for the expected single-session-at-a-time use |
| Retrieval returns wrong pattern, planner follows it | Planner is still LLM-driven and can override a low-confidence retrieval. Confidence is one input, not a gate |
| Sensitive data in error messages leaks into pattern files | Error signatures are substrings the operator authors; raw error messages live in case files which are repo-local. No different from current `fix-rubrics.md` exposure |
| Corpus exceeds ~200 patterns | Compaction step (manual). If it routinely exceeds 500 the categorization needs restructuring |

## 9. Migration

One PR removes `fix-learnings.jsonl` and the line in `update_progress.sh` that writes to it. Same PR adds `learnings/` directory with the nine seed pattern files (§6) and the `bin/` and `lib/` files. No data migration — the JSONL has no useful data.

Existing in-flight fix-batch sessions are unaffected because all retrieval/save calls are additions; existing phase contracts are unchanged.

## 10. Open questions

- **Cross-skill reuse** — kept as skill-local for now (decided in this design). If a second skill emerges that wants to reuse the store, the natural path is to lift `lib/learnings/` to `lib/learnings/` at repo root. Deferred until that need is real.
- **Pattern review workflow** — auto-drafted stubs need human polish but the system never blocks on it. We may want a `bin/learnings-stats --dirty` mode that lists stubs needing review. Deferred.
- **Telemetry of which pattern the planner actually used** — the planner currently does not emit a structured `used_pattern_id` field. Adding it would let the hit-rate-vs-success metric be more precise (today it can only see "retrieval returned ≥1"). Deferred to a follow-up.

## 11. Out-of-scope follow-ups

These are surfaced in the source session but do not belong in this spec:

- **S1 producer fix** — `ci-batch-report` writes raw newlines into `progress.json` `locatorSnippet` field; should `JSON.stringify` properly. Separate PR.
- **S4 retry-cap optimization** — when iteration > 0, drop wdio retry count to 1 in orchestrate/phase4. Small change, separate PR.
- **S7 BasePage coord bug** — `pageObjects/base/BasePage.js` in the web-dossier repo uses `getLocation()` (page-relative) where `getBoundingClientRect()` (viewport-relative) is needed. Different repo, separate PR there.
- **S11 dataset_pin harness flag** — repo-level affordance for tests to declare cold-cache / pinned-dataset semantics. Larger feature, separate design.

## 12. Appendix — data shapes referenced above

### Pattern frontmatter (full schema)

```yaml
id: <category>/<slug>              # required, unique, doubles as URL-safe identifier
category: <directory-name>         # required, must match parent directory
layer: <one-of>                    # required: producer-bug | verify-signal | planner-heuristic | spec-fix | repo-infra | workflow
error_signatures: [<substring>...] # required, ≥1 entry, used for retrieval scoring
spec_globs: [<glob>...]            # optional, narrows retrieval to specific paths
verify_signal: <SIGNAL_NAME>       # optional, present iff layer == verify-signal
severity: <one-of>                 # required: spec-fixable | structural | infra-only
confidence: <0..1>                 # required, operator-set
hits: <int>                        # required, default 0, bumped on match
linked_cases: [<case-id>...]       # required, default [], appended on match
created_at: <YYYY-MM-DD>           # required
updated_at: <YYYY-MM-DD>           # required, refreshed on every hit++
```

### Case frontmatter

```yaml
id: <YYYY-MM-DD>__<TC>__<status>__<commit_sha7>
tc_id: <TC>
spec_file: <relative path>
status: PASS | FAIL                # FAIL means manual_review_needed
iterations: <int>
matched_pattern: <pattern-id>      # empty string if no match
verify_signal: <SIGNAL_NAME>       # optional
commit_sha: <full sha>
errorMsg: |
  <multi-line raw error message>
diff_summary: |
  <short summary of the applied edit>
```

### `bin/learnings-search` modes

- `--mode=plan` → top-K patterns as JSON array, used pre-planner.
- `--mode=verify` → single best matching `verify_signal` (or empty), used for FAIL upgrade.
- `--mode=short-circuit` → boolean `should_short_circuit`, used after FAIL on iteration > 0.

# qa-plan-orchestrator — XMindMark companion artifact

**Status:** Approved (design phase)
**Date:** 2026-04-27
**Skill:** `skills/qa-plan-orchestrator`
**Touched phase:** Phase 7 (Finalization)

---

## Problem

`qa_plan_final.md` produced by Phase 7 is standard Markdown — H1 title, H2/H3 section headings, `**Key:** value` frontmatter lines, `---` separators, and Markdown tables. The [markxmind](https://github.com/jinzcdev/markxmind) library at <https://markxmind.js.org/> uses **XMindMark** syntax, not standard Markdown. Five concrete incompatibilities cause silent data loss when the current `qa_plan_final.md` is pasted in:

1. `# Heading` is kept literally → central topic becomes `# Feature…`
2. `**Key:** value` lines without a leading bullet are silently dropped → all frontmatter metadata is lost.
3. `---` is parsed as a phantom blank node.
4. `## Section` / `### Subsection` headings are unrecognised → text and everything beneath is silently dropped until the next bullet.
5. `| col | col |` table rows are not parsed → dropped.

The user has hand-validated a Python converter (`convert_to_xmindmark.py`) that transforms a real run's `.md` into a markxmind-compatible `.xmindmark`. The transformed file imports cleanly into markxmind and renders the expected mind map. The validated input/output pair lives at `output/qa-plan-orchestrator/BCIN-7624/qa_plan_final.{md,xmindmark}`.

Currently the converter is a one-off script the operator must remember to run. We want it to be an automatic post-step of Phase 7 so every run produces both files.

## Goals

- Phase 7 emits `qa_plan_final.xmindmark` next to `qa_plan_final.md` on every successful finalization.
- The conversion is byte-identical to the existing Python converter on the BCIN-7624 fixture (locked in by a golden-file test).
- The orchestrator gains no new runtime dependencies (no Python prerequisite).
- A conversion failure does not block Phase 7 completion or notifications — `.md` remains the canonical artifact.
- The operator is told the companion file exists (console log + finalization record).

## Non-Goals

- Changing the format of `qa_plan_final.md` itself. It stays human-friendly Markdown for Confluence rendering and reviewer reading.
- Auto-exporting to binary `.xmind` format. The operator pastes `.xmindmark` into <https://markxmind.js.org/> and exports from there.
- Notifying Feishu/Teams recipients about the new file. Recipients have no filesystem access; surfacing it in the chat card is noise.
- Adding new env vars, CLI flags, or workflow phases.
- Tracking a conversion-cost line in `cost_report.json` — the transform makes no LLM calls.

## Architecture

### New module

`skills/qa-plan-orchestrator/scripts/lib/xmindmarkConverter.mjs` — a single ESM module exporting one pure function:

```js
/**
 * Convert a qa_plan_final.md (standard Markdown) into XMindMark text suitable
 * for https://markxmind.js.org/. Pure: no I/O, no globals, deterministic.
 *
 * @param {string} markdown
 * @returns {string} XMindMark-formatted text
 */
export function convertMarkdownToXmindmark(markdown) { … }
```

No I/O, no env reads, no logging. Mirrors how `finalPlanSummary.mjs` and `wikiHelpers.mjs` are structured: pure data transforms exposed as named exports, FS work belongs to the caller.

### Conversion rules

The function applies the following rules in order, scanning line-by-line. Each rule is taken directly from the Python implementation that the user validated against the BCIN-7624 fixture.

| # | Input pattern              | Output                                           | Notes                                                                 |
|---|----------------------------|--------------------------------------------------|-----------------------------------------------------------------------|
| 1 | Line starts with `# `      | Same line minus the leading `# `                 | Becomes the central topic. Only matches `# `, not `#`.                |
| 2 | Line starts with `## `     | Blank line, then `- <heading text>`              | Promotes H2 to a root-level XMindMark topic.                          |
| 3 | Line starts with `### `    | `    - <heading text>` (4-space indent)          | Promotes H3 to a first-level subtopic.                                |
| 4 | Trimmed line is `---`      | Drop                                             | YAML frontmatter / horizontal-rule separator removal.                 |
| 5 | Trimmed line starts with `\|` | Drop                                          | Drops both data rows and alignment rows of Markdown tables.           |
| 6 | Top-level `**Key:** value` | `- Key: value` with bare URLs wrapped `[L:url]`  | Only when the line has no leading whitespace. Trailing `: ` stripped. |
| 7 | Any other line             | Replace any leading `* ` (at any indent) with `- ` | Preserves indentation. Required because XMindMark only accepts `-`. |

A line that matches an earlier rule short-circuits and does not fall through.

### Phase 7 integration

In `runPhase.mjs` `runPhase7`, the conversion step lands **after** the finalization-record write and **before** the Feishu notification:

```text
runPhase7(featureId, runDir, dryRun)
├── selectPromotionSource …
├── archive previous qa_plan_final.md (if any)
├── copyFile(sourcePath, finalPath)
├── write finalization_record_<id>.md
├── generateFinalPlanSummaryFromRunDir
├── ── NEW: convert + write qa_plan_final.xmindmark ──
│       (archive any existing .xmindmark with same compact-timestamp pattern)
│       (on failure: log XMINDMARK_CONVERT_FAILED, continue)
│       (append "XMindMark companion: …" line to finalization_record_<id>.md)
├── notifyFeishu / notifyTeams
└── PHASE_7_COMPLETE: <finalPath>
    PHASE_7_COMPLETE_XMINDMARK: <xmindmarkPath>   ← NEW
```

Behaviors:

- **Always-on.** No flag, no opt-out. Every successful finalization produces both files.
- **Re-run archival.** If `qa_plan_final.xmindmark` already exists from a prior run, it is renamed to `qa_plan_final_<compactTimestamp>.xmindmark` before the new file is written — exactly mirroring the existing `qa_plan_final.md` archival at `runPhase.mjs:362-365`. Both archives use the same `nowCompactTimestamp()` value within a single run.
- **Warn-and-continue on failure.** If `convertMarkdownToXmindmark` throws or the write fails, log `XMINDMARK_CONVERT_FAILED: <message>`, skip the finalization-record append and the `PHASE_7_COMPLETE_XMINDMARK` log, and let Phase 7 finish. Rationale: `qa_plan_final.md` is the canonical artifact and is already on disk; conversion is a convenience and should not roll back a successful run. Recovery is straightforward: investigate the failure, fix the converter, and re-run the orchestrator (Phase 7 re-promotes the same source draft idempotently).
- **Workflow state untouched.** No new keys in `task.json`, no new keys in `run.json`. The file lives next to the .md and is regenerated on every run.

### Console & artifact surface

- New stdout line after `PHASE_7_COMPLETE: <finalPath>`: `PHASE_7_COMPLETE_XMINDMARK: <xmindmarkPath>`.
- `finalization_record_<id>.md` gets a one-line trailer appended after the existing lineage sections:

  ```
  ## XMindMark companion

  - File: `qa_plan_final.xmindmark`
  - To render as XMind: paste the file contents into <https://markxmind.js.org/> and export.
  ```

- Feishu and Teams cards are unchanged.

## Cleanup

- **Delete** `skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py`. The Node module becomes the single source of truth. Anyone who needs the Python source can recover it from git history.
- **Leave** any per-run output copies (e.g. `output/qa-plan-orchestrator/BCIN-7624/convert_to_xmindmark.py`) untouched — they are transient operator artifacts in user-output directories.

## Tests

Two vitest files under `skills/qa-plan-orchestrator/scripts/test/`, following the project's TDD rules in `CLAUDE.md`.

### `xmindmarkConverter.test.mjs` — unit tests

One test per conversion rule plus combinations:

- H1 stripping: `# Title` → `Title`; only matches `# ` (with space), not `#Title` or `## H2`.
- H2 promotion: `## Section` → blank line + `- Section`; multiple H2s produce one blank line between each.
- H3 promotion: `### Sub` → `    - Sub` (exactly 4 leading spaces).
- `---` is dropped (both bare and surrounded by blank lines).
- Markdown table rows (`| a | b |`) and alignment rows (`|---|---|`) are dropped.
- `**Key:** value` rewrite: top-level only (`  **Key:** v` is left alone); bare URLs in the value get wrapped as `[L:url]`; trailing `:` and whitespace are stripped from `- Key:` when the value is empty.
- `* ` bullet → `- ` bullet at any indentation level; existing `- ` bullets are preserved.
- Idempotence: `convert(convert(md))` produces the same string as `convert(md)` for any input that contains only XMindMark-shaped lines after the first pass (used as a guardrail against accidental double-rewriting).

### `xmindmarkConverter.golden.test.mjs` — golden-file equivalence

- Fixture pair copied into `skills/qa-plan-orchestrator/scripts/test/fixtures/xmindmark/qa_plan_final.{md,xmindmark}` from the validated BCIN-7624 outputs.
- The test reads both files and asserts `convertMarkdownToXmindmark(mdInput) === xmindmarkExpected`.
- This locks in 1:1 byte-level parity with the Python converter the user already accepted. Any future change to the conversion rules must update the fixture deliberately.

### Integration coverage

No new Phase 7 subprocess test is required. `runPhase.test.mjs` already exercises Phase 7's promotion and notification path, and the conversion is a thin caller of a fully unit-tested pure function. If we discover a regression that the unit tests miss, we'll add a Phase 7 integration test then.

## Documentation

- Update `skills/qa-plan-orchestrator/SKILL.md` Output section (around line 70-88): add `qa_plan_final.xmindmark` to the directory tree with a one-line note ("paste into <https://markxmind.js.org/> to render as XMind").
- Add a CHANGELOG.md entry under the next version describing the new artifact and the deletion of the Python converter.

## Risks & open questions

- **Idempotence assumption.** The unit tests assert that the converter is idempotent for already-XMindMark-shaped lines, but if a draft happens to contain a literal `**Key:** value` written inside an indented bullet (which the rule already excludes), behavior is "leave alone" — verified against the BCIN-7624 fixture.
- **Encoding.** Both read and write use UTF-8 explicitly (matching the Python converter and `runPhase.mjs`'s existing `'utf8'` calls). Non-UTF-8 input is undefined behavior — no draft in the codebase has ever produced one.
- **Future format drift.** If Phase 6 / Phase 7 prompt builders start emitting new Markdown constructs the converter does not know about (e.g. fenced code blocks, blockquotes), the new constructs will fall through rule 7 untouched. That's the safest default — the worst case is markxmind silently drops them, which matches today's behavior. If new constructs appear and matter, add a rule and a test.

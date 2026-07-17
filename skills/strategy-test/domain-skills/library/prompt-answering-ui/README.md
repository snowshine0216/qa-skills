**Purpose:** Index of prompt-answering sub-topics promoted out of the canonical [`../prompt-answering-ui.md`](../prompt-answering-ui.md). The parent file remains the entry point — read it first for the live-run traps and the runtime overview (prompt-type table, common page structure, testing checklist). This sub-folder holds the per-type deep-dives extracted from the MicroStrategy Web Help docs.
**Related:** [../prompt-answering-ui.md](../prompt-answering-ui.md), [../prompt-concepts.md](../prompt-concepts.md), [../README.md](../README.md), [../report-authoring/prompts.md](../report-authoring/prompts.md), [../../bi-web/prompt-authoring.md](../../bi-web/prompt-authoring.md), [../../bi-web/url-api-prompt-answers.md](../../bi-web/url-api-prompt-answers.md), [../../_shared/prompt-on-first-run.md](../../_shared/prompt-on-first-run.md)

## Topics

- [prompt-types.md](./prompt-types.md) — the four runtime prompt types: **list selection** (Available/Selected panels, search syntax), **typed value** (field types + validation), **attribute filter** (Hierarchy / Attribute Qualification), **metric filter** (Set Qualification).
- [answer-reuse.md](./answer-reuse.md) — **file import** for attribute-filter prompts; **personal (saved) answers** — save, reuse, rename, delete.

## Cross-folder

The parent [../prompt-answering-ui.md](../prompt-answering-ui.md) carries the traps that actually bite during execution — the editor's `input[type=text][0]` collision, the mixed commit contracts in one dialog, the `mstrd-*` validation modal that swallows clicks. Prompt **concepts** (types, lifecycle, object model) live in [../prompt-concepts.md](../prompt-concepts.md). Prompted-**report** behavior in the Library report editor — re-prompt controls, saved defaults vs live-instance echo, Save-As prompt options — lives in [../report-authoring/prompts.md](../report-authoring/prompts.md).

## When to add a new topic file here

Following SKILL.md § "Capture & consolidate (self-owned evolution)", promote a finding to this sub-folder when:

- It applies beyond a single ticket and is non-obvious from existing files.
- It contains a copy-pasteable snippet (selector, eval, search-syntax pattern).
- It maps to a coherent prompt-answering sub-topic that the existing files don't already cover. Otherwise update an existing file in place.

**Keep every file at or under 250 lines** (`.claude/hooks/enforce-line-limit.mjs` is a hard gate). Split by sub-topic, never by concern.

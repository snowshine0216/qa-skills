---
name: strategy-knowledge
description: >
  Local wiki knowledge base for QA test plans. Collects operational and domain
  knowledge from skill runs, compiles wiki articles, and serves them to consumer
  skills via keyword search.
command: bash skills/strategy-knowledge/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-strategy-knowledge" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-strategy-knowledge" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# strategy-knowledge

A local wiki knowledge base that captures QA domain and operational knowledge across skill runs. Follows the Karpathy "LLM Knowledge Bases" pattern: raw output from source skills gets compiled into wiki articles with `[[wikilinks]]`, indexed into `_catalog.json`, and served to consumer skills via keyword search.

No vector DB. No external dependencies for retrieval. Pure JS keyword scorer over `_catalog.json`.

## Quick Start

```bash
# Scaffold knowledge directory with sample articles + build index
bash skills/strategy-knowledge/scripts/run.sh init

# Search for articles
bash skills/strategy-knowledge/scripts/run.sh retrieve --query "prompt import"

# List all articles
bash skills/strategy-knowledge/scripts/run.sh list

# Rebuild index after adding/editing articles
bash skills/strategy-knowledge/scripts/run.sh reindex

# Scan for uncollected raw output
bash skills/strategy-knowledge/scripts/run.sh scan

# Collect raw output from a source skill run
bash skills/strategy-knowledge/scripts/run.sh collect --source qa-browser-test --run BCIN-1234

# Compile raw output into a wiki article (two passes — emit manifest, then --llm-output)
bash skills/strategy-knowledge/scripts/run.sh compile --source qa-browser-test --run BCIN-1234

# Inspect the configured Confluence source (root page comes from config)
bash skills/strategy-knowledge/scripts/run.sh sync-confluence --show-config

# Review source, knowledge, golden, evaluation, and feedback inventory locally
bash skills/strategy-knowledge/scripts/run.sh dashboard

# Run all retrieval and XMind-golden compatibility gates without network access
bash skills/strategy-knowledge/scripts/run.sh evaluate-corpus --offline --suite all
```

## Commands

### `init`

Scaffolds the `knowledge/` directory with sample articles and runs `reindex`.
Safe to re-run: skips files that already exist.

### `reindex`

Scans `knowledge/domain/` and `knowledge/operational/`, parses article frontmatter,
builds `_catalog.json` and `_index.md`. Both files are gitignored (derived artifacts).

Prints summary: "Indexed N articles (X domain, Y operational). Z warnings."

### `retrieve --query <text> [--limit N] [--type domain|operational] [--json]`

Search the knowledge base by keyword. Returns ranked results.

- `--query` (required): search text
- `--limit`: max results (default: 5)
- `--type`: filter by article type
- `--json`: output as JSON instead of table

### `list [--type domain|operational] [--tag <tag>] [--status <status>]`

List all articles in the knowledge base. Reads from `_catalog.json`.

- `--type`: filter by domain or operational
- `--tag`: filter by tag
- `--status`: filter by status (default: shows all)

### `scan`

Scan source skill output directories for uncollected raw output.
Reports what can be collected without performing any action.

### `sync-confluence [--source <source-id>] [--show-config]`

Resolve an offline-corpus source from
`config/confluence-sources.json`. The default source requires no root-page
argument. `--root-page-id` is rejected because source roots are config-owned.

The command performs bounded parallel discovery, immutable page/attachment
mirroring, XMind conversion, release inventory/classification, and staging. Use
`--release YY.MM`, `--report <json>`, `--resume <run-id>`, or
`--retry-failed <run-id>`; a second unchanged run reports zero writes and
downloads. Page, attachment, and XMind workers are bounded at 4/2/2; every run
persists S1–S5 and stops at `awaiting-review`. Only XMind-backed plans become
active golden candidates, while other plans retain an explicit skip disposition. See
[`references/offline-corpus-contract.md`](references/offline-corpus-contract.md)
for governance/taxonomy boundaries and
[`references/sync-operations.md`](references/sync-operations.md) for operation
and XMind recovery.

### `dashboard [--port N]`

Starts the knowledge inventory dashboard on `127.0.0.1:4319` by default. The
dashboard reads configured releases, committed source/knowledge/golden indexes,
and offline evaluation outputs. Its header can start only a source/release pair
already declared in `config/confluence-sources.json`; it never accepts a root
page ID or arbitrary command.

Generated artifacts are previewed by stable artifact ID and digest. Approval
and feedback append pending digest-bound events; the dashboard does not expose a
publish endpoint. Use the owning `apply-feedback` flow after review. Active sync
and evaluation runs persist under the dashboard state root, so a browser reload
reconnects to their current progress. Evaluation is optional; an absent or empty
evaluation root never blocks inventory or review. Use `--port N` only to change
the localhost port. The complete operator guide is
[`tools/knowledge-dashboard/README.md`](../../tools/knowledge-dashboard/README.md).

### `process-approved prepare|apply|resume`

The operator-owned processor is explicitly two phase. `prepare --state-root <dir>
--knowledge-root <dir> --repo-root <dir> [--run-id <id>]` freezes the current Needs
process inputs and writes the durable input manifest plus `processor-prompt.json`.
Give that prompt to an external IDE/LLM and save its versioned result as JSON. Then
run `apply` with the same roots, `--run-id`, and `--processor-output <json>`.
`resume` re-verifies an already persisted output manifest and may accept the output
file when it was not persisted yet. No command invokes an LLM or exposes a dashboard
trigger. Exit code `0` means Prepared or Completed, `1` is invalid command usage,
and `3` is invalid external output or a durable processing failure.

The dashboard's **Review Center** is the authoritative operator surface for Queue,
newest-first Feedback, and human Decision history. Its sidecar state, feedback log,
and journal are under `<mainRoot>/output/knowledge-dashboard`; it projects exact
digests and never rewrites `knowledge/staging/*.json`. Review actions require a
comment and move sources through Draft, Needs review, Needs process, Changes
requested, Published, Processed, and Rejected. The dashboard never invokes an LLM:
use `process-approved prepare`, provide the frozen prompt to an external IDE/LLM,
then `apply` or `resume` with the durable run ID.

### `evaluate-corpus --offline [--suite all|phase0|phase45|golden] [--output <dir>]`

Runs the pinned `qa-plan-orchestrator` knowledge-corpus benchmark through the
same skill entry point operators use for sync and review. Offline mode is
mandatory and output is confined to the dynamically resolved main worktree's
`output/knowledge-corpus`. Phase 0 has 14 cases, Phase 4.5 has 11 cases, and
the current XMind-only pilot has eight hierarchy-compatible candidates.
`source-hierarchy.json` remains human-readable while
`coverage-obligations.json` supplies terminal-leaf scoring; internal group
nodes do not inflate the denominator and grouped scenarios retain every mapped
obligation ID. Approved goldens are scored; candidates remain visible and
unscored. Baseline changes require a separate digest-bound adjudication. See
[`references/review-and-promotion.md`](references/review-and-promotion.md).

### `collect --source <skill> --run <key>`

Copy `.md` output files from a source skill run into `knowledge/raw/<source>/<key>/`.
Also mirrors the `context/` subdirectory if present.

- `--source`: source skill name (`qa-browser-test`, `qa-plan-orchestrator`, `defects-analysis`, `customer-defect-triage`, `rca`)
- `--run`: Jira issue key (e.g. `BCIN-1234`)

For `--source qa-plans`, pass an explicit `--qa-run` directory and follow the [qa-plans source contract](references/qa-plans-source.md).

After a successful collect, prints an advisory with the next `compile` command.

Closed customer-defect records are an accepted collect source (`customer-defect-triage`). Collection copies `closed_defect_record.json` only after fail-closed schema, secret-scan, and `validateClosedDefectRecord` checks, together with the paired `closed-defect.md` when that JSON is valid, into `knowledge/raw/customer-defect-triage/<issueKey>/<closureRevision>/`. Same-revision re-collect is idempotent; a later closure of the same issue does not overwrite an earlier raw revision. Incomplete closures stay in raw inventory; only ready records compile to `status: draft`. Reviewed promotion remains the existing human `promote` workflow and is never written by collect or compile.

Approved, posted RCAs are an accepted collect source (`rca`). `collect --source rca --run <KEY>` copies only `output/rca/<KEY>/rca.md` and its `meta.json` (exactly `{issueKey, jiraCommentId, approvalRef, approvedAt}`) into `knowledge/raw/rca/<KEY>/<jiraCommentId>/`, writing the bytes it checked. It refuses the RCA, writes nothing and exits 1 when `output/rca/<KEY>` is missing, when `meta.json` lacks `jiraCommentId` or `approvalRef` or has any other key, when `issueKey` is not `<KEY>`, `jiraCommentId` is not a digit string without leading zeros (1-20 digits), `approvedAt` is not a real ISO instant with a zone, `rca.md` is empty, the run dir, either file or the `raw/rca` destination is a symlink, or either file fails the secret scan (the existing customer-defect scan plus GitHub and Slack tokens, AWS key ids, JWTs, private key blocks, `user:password@` URLs, `*_PASSWORD=` assignments and `--password <value>`). Customer names are not redacted; the secret scan is the only content-safety rule. Re-collecting the same comment id with the same bytes is a no-op; different bytes under a collected comment id are refused and never overwrite it; a new comment id is a new revision dir beside the earlier ones. An unexpected I/O error is raised (exit 1, `[collect] Error:`) after the staging dir and an empty `raw/rca/<KEY>/` are removed. After a collect the advisory names the revision: `compile --source rca --run <KEY>/<commentId>`. `compile` takes that revision path for `rca` and refuses a bare `<KEY>` (exit 1); the human `promote` is unchanged.

### `compile --source <skill> --run <key>`

Send raw collected files to the `qa-wiki-compiler` subagent and synthesize a wiki article.
For `--source rca`, `<key>` is the collected revision `<KEY>/<commentId>` (reads `raw/rca/<KEY>/<commentId>/`;
the article slug ends `-<KEY>-<commentId>`); a bare `<KEY>` is refused with exit 1.
The output article is written to `knowledge/domain/` or `knowledge/operational/` with
`status: draft`.

> **Retrieval eligibility:** `draft` and `reviewed` articles are BOTH eligible for
> retrieval — only `deprecated` is excluded by default (see `wikiRetrieval.retrieve`).
> A `draft` therefore *is* surfaced to consumers; `status` records review maturity,
> not retrieval gating. Run `promote` (below) to fold drafts into the reviewed base.

- `--source`: source skill name
- `--run`: Jira issue key
- On error, prints a copy-pasteable retry command

After compile, run `reindex` to update `_catalog.json`.

> **Capability-matrix fusion guard (Item 3.6, ADR 0025):** an article whose frontmatter
> `tags` include `capability-matrix` is a hand-curated, single-capability trust boundary
> (e.g. `knowledge/domain/capability-matrix-advanced-sort.md`) — never fuse material. It
> is excluded from merge-target selection AND from being fused in as an incoming/source
> article, even when it shares a `source` key or has strong tag/title overlap with another
> draft. (Incident: commit `d65b4497` fused this article into three unrelated feature
> narratives via exactly this path and flipped it to `status: reviewed`, bypassing human
> review.) See `isCapabilityMatrixEntry` in `scripts/lib/capability-guard/capabilityMatrixGuard.mjs`.

### `fuse --source <skill> --run <key> [--fuse-output <file>]`

One-shot same-source consolidation: finds every catalog entry sharing the run's
`<skill>/<key>` source key, picks the oldest non-reviewed entry as the fuse target, and
LLM-merges the rest into it as duplicates. Emits `SPAWN_MANIFEST_FUSE`; re-run with
`--fuse-output <file>` to apply.

- `--source` / `--run`: identify the same-source group to consolidate
- Fewer than 2 same-source, non-reviewed entries: no-op, exits 0

> **Capability-matrix fusion guard (Item 3.6, ADR 0025):** a `capability-matrix`-tagged
> entry is excluded from BOTH the target and duplicate/`_archives` roles here, even when
> it is the oldest same-source match. The fused-write boundary (`writeFusedArticle` in
> `scripts/lib/compile/articleCompiler.mjs`) independently rereads the target and every
> `_archives` entry from disk before writing anything — so even a forged or stale
> `spawn_manifest_fuse.json` naming the capability article cannot merge-then-archive it.
> A blocked attempt refuses with `FUSE_CAPABILITY_MATRIX_FORBIDDEN` and leaves every
> file's bytes unchanged.

### `promote [--promote-output <file>]`

Curate the knowledge base by promoting `draft` **domain/operational** articles into the
reviewed (canonical) base. `cross_functional` articles are never promoted — the XF
reservoir is consumed as `draft` by design (Phase 4.5).

Two outcomes per draft:
- **Novel draft** (no related reviewed article): flipped to `status: reviewed` in place
  (deterministic; no LLM).
- **Mergeable draft** (a reviewed article of the same type shares ≥1 tag): the draft is
  folded into that article via an LLM fuse, written back as `reviewed`, and the draft
  archived. Emits `SPAWN_MANIFEST_PROMOTE`; re-run with `--promote-output <file>` to apply.

`promote` is invoked **automatically in qa-plan-orchestrator Phase 0** (before wiki
retrieval) so the current run reads a freshly curated
base; it is also available standalone here. Disable the Phase 0 trigger with
`STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false`. The bare `reindex` command does NOT promote.

> **Capability-matrix fusion guard (Item 3.6, ADR 0025):** a `capability-matrix`-tagged
> draft is never promotable — it is excluded from draft classification (never flipped in
> place, never proposed as merge material) AND from target selection (never a fold-into
> target for another draft), reviewed or not. Encountering one logs exactly:
> `PROMOTE_SKIP_CAPABILITY_MATRIX: <path> is a hand-curated capability article — excluded
> from promote (never fused, never auto-flipped)`. Promotion of the capability article
> itself is a deliberate, named admin step (Item 5) — never this automated command.

## Article Format

Articles live in `knowledge/domain/` or `knowledge/operational/` as markdown files
with YAML frontmatter:

```markdown
---
title: "Article Title"
type: domain
tags: [report, authoring]
source: "qa-plan-orchestrator/BCIN-1234"
source_files:
  - output/qa-plan-orchestrator/BCIN-1234/lessons.md
status: draft
created_at: "2026-04-14T10:00:00Z"
updated_at: "2026-04-14T10:00:00Z"
---

# Article Title

Content with [[wikilinks]] to other articles.
```

### Article Types

- **domain**: How features work (prompt types, report behavior, API contracts)
- **operational**: How to test them (selectors, navigation patterns, session handling)

### Structured facets

New offline-corpus artifacts distinguish execution plane, client surface,
backend component, product object, quality dimension, and source artifact kind.
In particular, `server` is an execution plane; iServer and Modeling Service are
backend components; `document` is a product object; and an attached document is
a `document-file` source artifact. Flat compatibility tags are derived from
these facets.

### Status Values

- **draft**: New or unreviewed article
- **reviewed**: Verified by a human
- **deprecated**: No longer current. Excluded from retrieval by default.

## Consumer Integration

Consumer skills use the shared facade at `lib/wiki-retrieval.mjs`:

```javascript
import { loadRelevantKnowledge } from '../../lib/wiki-retrieval.mjs'

const { articles, warnings } = await loadRelevantKnowledge({
  queryTexts: ['prompt import progress'],
  limit: 3,
  type: 'operational',
})
```

Consumer output includes `[wiki] Loaded N articles` or `[wiki] No knowledge loaded: reason`.

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `KNOWLEDGE_DIR` | Override knowledge directory path | `${repoRoot}/knowledge` |
## Lifecycle

```bash
# 1. Initialize (first time)
bash skills/strategy-knowledge/scripts/run.sh init

# 2a. Write articles manually
#     Create .md files in knowledge/domain/ or knowledge/operational/

# 2b. Or collect + compile from a source skill run (Phase 2 ingest)
bash skills/strategy-knowledge/scripts/run.sh collect --source qa-browser-test --run BCIN-1234
```

> **Compile mode:** the command emits `SPAWN_MANIFEST: <path>` and exits 0. The calling agent dispatches the `qa-wiki-compiler` subagent (definition at `.claude/agents/qa-wiki-compiler.agent.md`), which writes the article body to `knowledge/raw/<source>/<run>/llm_compile_output.md`. Re-run the same command with `--llm-output knowledge/raw/<source>/<run>/llm_compile_output.md` and the script validates and writes the article to `knowledge/operational/`. There is no in-process alternative. Compile SKIPS entirely — logging which article and why — when an article already covers this source/run and no collected raw file has changed since it was written; pass `--force` to override.

```bash
bash skills/strategy-knowledge/scripts/run.sh compile --source qa-browser-test --run BCIN-1234

# 3. Rebuild index
bash skills/strategy-knowledge/scripts/run.sh reindex

# 4. Search
bash skills/strategy-knowledge/scripts/run.sh retrieve --query "session timeout"
```

### Ingest pipeline (Phase 2)

Source skills (`qa-browser-test`, `qa-plan-orchestrator`, `defects-analysis`) print an
advisory at the end of their runs suggesting `collect` + `compile` commands. This is
informational — you decide when to ingest.

The full flow:

```
source skill run
  → output/<skill>/<key>/*.md
  → collect  → knowledge/raw/<skill>/<key>/*.md
  → compile  → knowledge/operational/<slug>.md  (status: draft)
  → reindex  → _catalog.json updated
  → retrieve → article available in search
```

Compiled articles default to `status: draft` and are immediately retrieval-eligible (only
`deprecated` is excluded). To curate them into the reviewed base — either manually editing
`status: reviewed`, or via `promote` (automatic in qa-plan-orchestrator Phase 0) which folds
mergeable drafts into related reviewed articles and flips novel drafts in place.

## Directory Structure

```
knowledge/
  _catalog.json        # (gitignored) Search index, rebuilt by reindex
  _index.md            # (gitignored) Human-readable table
  _retrieval.log.jsonl # (gitignored) Retrieval telemetry
  _template.md         # Article template
  domain/              # Feature behavior articles
  operational/         # Testing pattern articles
  raw/                 # (gitignored) Staging area for collected output
```

## Epilogue (run last)

```bash
# <!-- qa-skills-telemetry -->
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "strategy-knowledge" "success" --source "skill-tool" 2>/dev/null || true
```

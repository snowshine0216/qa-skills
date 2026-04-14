<!-- /autoplan restore point: /Users/vizcitest/.gstack/projects/xuyin_mstr-qa-skills/worktree-sunny-tumbling-liskov-autoplan-restore-20260414.md -->
# Plan: strategy-knowledge Skill

## Context

The qa-skills repo has three core skills (qa-plan-orchestrator, qa-browser-test, defects-analysis) that produce valuable knowledge as a side effect: domain knowledge about feature behavior, operational knowledge about selectors/navigation/API patterns, and test lessons. This knowledge is trapped in per-run output directories, invisible to future runs. A QA plan for Feature B doesn't benefit from lessons learned testing Feature A.

This plan implements a `strategy-knowledge` skill — a local wiki / vectorless RAG knowledge base following the Karpathy "LLM Knowledge Bases" pattern: raw output → LLM compile → wiki articles with `[[wikilinks]]` → `_index.md` table → keyword search retrieval. No vector DB, no `@tobilu/qmd`, zero new dependencies for retrieval.

## Design Document

Full design doc: `~/.gstack/projects/xuyin_mstr-qa-skills/vizcitest-worktree-sunny-tumbling-liskov-design-20260414-104657.md`

Survived 2 rounds of adversarial review. 12 issues found and fixed in round 1, 5 additional issues found and fixed in round 2. All dimensions pass.

## Key Decisions

1. **`knowledge/` at repo root** — git-tracked, not in `output/` (gitignored) or `skills/` (wrong semantics)
2. **Pure JS keyword scorer** — zero dependencies, tokenize + term-overlap scoring over `_catalog.json`. No `@tobilu/qmd`.
3. **Two article types**: `domain/` (how features work) and `operational/` (how to test them)
4. **`[[wikilinks]]`** + YAML frontmatter on every article — Obsidian-compatible
5. **Auto-collect, advisory compile** — `collect` runs automatically after source skills (zero LLM, zero cost). `compile` stays advisory until Phase 4.
6. **Git-based multi-user sharing** — articles are separate files, `_catalog.json` is regenerated
7. **Compile deduplication**: new article with numeric suffix (safe default, no data loss)
8. **Article status field**: `status: draft | reviewed | deprecated` in frontmatter. Compiled articles default to `draft`. Retrieval returns `reviewed` by default.
9. **Pack precedence**: Knowledge packs take priority over wiki articles at consumer level. Wiki fills remaining context budget.
10. **Catalog staleness check**: `wikiRetrieval.mjs` checks mtime of articles vs `_catalog.json`, warns if stale.
11. **Retrieval telemetry**: Structured JSON log of every retrieval call (query, results, timestamp).

## Implementation Phases

### Phase 1: Foundation + First Consumer (core skill + retrieval + auto-injection)
- Skill skeleton: `SKILL.md`, `package.json`, `scripts/run.sh`
- Pure modules: `tagRegistry.mjs`, `articleFrontmatter.mjs`, `keywordSearch.mjs`, `catalogBuilder.mjs`, `indexRenderer.mjs`, `wikilinkResolver.mjs`
- I/O: `wikiRetrieval.mjs` (with staleness check + retrieval telemetry)
- Shared facade: `lib/wiki-retrieval.mjs`
- Commands: `reindex`, `retrieve`
- Seed: `knowledge/` directory structure + 2-3 hand-written articles from existing BCIN-2681/BCED-4945 output
- Consumer skeleton: qa-plan-orchestrator Phase 0 loads wiki articles parallel with knowledge pack (packs take precedence)
- All modules have tests in `scripts/test/`
- **Exit:** `reindex` builds catalog. `retrieve --query "prompt import"` returns ranked results. qa-plan-orchestrator auto-loads wiki context.

### Phase 2: Ingest pipeline (collect + compile)
- `rawCollector.mjs` + test — copies relevant output files per source skill
- `articleCompiler.mjs` + test — LLM synthesis via SPAWN_BRIDGE, outputs `status: draft`
- Commands: `collect`, `compile`
- Auto-collect hooks in qa-plan-orchestrator, qa-browser-test, defects-analysis (zero LLM, runs by default)
- Advisory compile hooks (print "run compile to synthesize")
- **Exit:** `collect --source qa-browser-test --run X` copies files. `compile` produces a wiki article with `status: draft`.

### Phase 3: Full consumer integration
- qa-browser-test `test_plan` + `execution` stages: inject operational knowledge
- defects-analysis Phase 1: load domain context after Jira fetch
- **Exit:** qa-plan-orchestrator produces `context/wiki_knowledge_<KEY>.md`.

### Phase 4: Multi-user + polish
- `exportImport.mjs` — tar.gz export/import with last-writer-wins merge
- Active hooks (`--enrich-kb` flag)
- Auto-compile flag
- Full SKILL.md documentation

## Critical Files

### New files
- `skills/strategy-knowledge/SKILL.md`
- `skills/strategy-knowledge/package.json`
- `skills/strategy-knowledge/scripts/run.sh`
- `skills/strategy-knowledge/scripts/lib/tagRegistry.mjs`
- `skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs`
- `skills/strategy-knowledge/scripts/lib/keywordSearch.mjs`
- `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs`
- `skills/strategy-knowledge/scripts/lib/indexRenderer.mjs`
- `skills/strategy-knowledge/scripts/lib/wikilinkResolver.mjs`
- `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs`
- `skills/strategy-knowledge/scripts/lib/rawCollector.mjs`
- `skills/strategy-knowledge/scripts/lib/articleCompiler.mjs`
- `skills/strategy-knowledge/scripts/lib/exportImport.mjs`
- `lib/wiki-retrieval.mjs` (shared facade)
- `knowledge/_index.md`, `knowledge/_catalog.json`, `knowledge/raw/.gitignore`
- `knowledge/domain/*.md`, `knowledge/operational/*.md` (seed articles)

### Modified files (Phase 2-3)
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` — wiki retrieval in Phase 0
- `skills/qa-browser-test/scripts/lib/runStage.mjs` — wiki retrieval in test_plan + execution
- `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs` — inject wiki knowledge into scenario prompts
- `skills/defects-analysis/scripts/phase1.sh` — wiki retrieval after Jira fetch

### Existing code to reuse
- `lib/json-io.mjs` — `readJson`, `writeJson`, `fileExists`, `nowIso`
- `lib/spawn-bridge.mjs` — `callBridge` for LLM calls in articleCompiler
- `lib/output.mjs` — `buildSkillRunPath` for locating source skill output dirs
- `skills/qa-browser-test/scripts/lib/learningCapture.mjs` — truncation pattern for oversized inputs

## Verification

1. **Phase 1 smoke test:** Hand-write 2-3 articles, run `reindex`, verify `_catalog.json` is correct, run `retrieve --query "prompt import"` and verify ranked results
2. **Unit tests:** Every module in `scripts/lib/` has a corresponding `.test.mjs`. Run `npm test` from skill root.
3. **Obsidian check:** Open `knowledge/` as Obsidian vault, verify `_index.md` renders, `[[wikilinks]]` resolve, graph view shows connections
4. **Integration test (Phase 3):** Run qa-plan-orchestrator for a feature, verify `context/wiki_knowledge_<KEY>.md` exists and contains relevant wiki content
5. **Multi-user test (Phase 4):** Two users compile articles, merge via git, run `reindex`, verify no conflicts

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR (via /autoplan) | 10 findings, 7 accepted, 3 deferred |
| Codex Review | `/codex review` | Independent 2nd opinion | 0 | UNAVAILABLE | Codex connection error |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | CLEAR (via /autoplan) [subagent-only] | 22 findings, 17 accepted, 5 deferred |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | SKIPPED | No UI scope |
| DX Review | `/plan-devex-review` | Developer experience gaps | 1 | CLEAR (via /autoplan) [subagent-only] | 27 findings, 21 accepted, 5 deferred, 1 taste |

**VERDICT:** CEO + ENG + DX CLEARED. All phases complete. 1 taste decision at gate.

## NOT in scope

- Semantic/vector search (minisearch or embeddings) — deferred until keyword search shows precision drop
- Auto-compile on every run — deferred to Phase 4
- Knowledge pack → wiki migration — acknowledged as long-term path
- Coverage dashboards — future enhancement
- CJK word segmentation via Intl.Segmenter — future, most content English
- Keyword search eval set with precision threshold — deferred to TODOS.md
- Submodule extraction for knowledge/ at 100+ articles — acknowledged as future decision point
- Intelligent merge deduplication (LLM-assisted) — future Phase 5+
- Cross-repo knowledge sharing beyond export/import — future

## What already exists

- `lib/json-io.mjs` — readJson, writeJson, fileExists, nowIso → reuse directly
- `lib/spawn-bridge.mjs` — callBridge → reuse for compile command
- `lib/output.mjs` — buildSkillRunPath → reuse for raw collector
- `learningCapture.mjs` — truncation pattern → reuse for oversized compile inputs
- `scenarioRunner.mjs` — lessonsText injection → same pattern for wiki injection
- Knowledge pack system → coexists, packs take precedence at consumer level

## Eng Review — Architecture

```
ARCHITECTURE DEPENDENCY GRAPH
═══════════════════════════════════════════════════════════════

  ┌─────────────────────────────────────────────────────────┐
  │                    CONSUMERS                             │
  │  qa-plan-orchestrator  qa-browser-test  defects-analysis │
  └──────────┬──────────────────┬──────────────────┬────────┘
             │                  │                  │
             ▼                  ▼                  ▼
  ┌─────────────────────────────────────────────────────────┐
  │              lib/wiki-retrieval.mjs                      │
  │              (shared facade — pure function)              │
  └───────────────────────┬─────────────────────────────────┘
                          │
                          ▼
  ┌─────────────────────────────────────────────────────────┐
  │          skills/strategy-knowledge/                      │
  │                                                          │
  │  ┌──────────────┐  ┌──────────────┐  ┌───────────────┐ │
  │  │ keywordSearch │  │ catalogBuilder│  │ indexRenderer  │ │
  │  │    .mjs       │  │    .mjs      │  │    .mjs       │ │
  │  │ (pure: score) │  │ (I/O: read   │  │ (pure: render)│ │
  │  └───────┬──────┘  │  articles,    │  └───────────────┘ │
  │          │         │  write catalog)│                    │
  │          │         └──────┬────────┘                    │
  │          │                │                              │
  │          ▼                ▼                              │
  │  ┌────────────────────────────────────┐                 │
  │  │   knowledge/_catalog.json          │  ← GITIGNORED  │
  │  │   (schema_version: 1, entries[])   │    regenerated  │
  │  └────────────────────────────────────┘                 │
  │          ▲                                               │
  │          │ reads                                         │
  │  ┌───────┴────────┐  ┌──────────────┐                  │
  │  │ wikiRetrieval   │  │ articleFront- │                  │
  │  │    .mjs         │  │  matter.mjs  │                  │
  │  │ (I/O: staleness │  │ (pure: parse/│                  │
  │  │  check via hash,│  │  serialize   │                  │
  │  │  telemetry log) │  │  limited YAML│                  │
  │  └────────────────┘  └──────────────┘                  │
  │                                                          │
  │  ┌──────────────┐  ┌──────────────┐  ┌───────────────┐ │
  │  │ rawCollector  │  │ articleComp-  │  │ exportImport  │ │
  │  │    .mjs       │  │  iler.mjs    │  │    .mjs       │ │
  │  │ (I/O: copy    │  │ (I/O: spawn  │  │ (I/O: tar.gz  │ │
  │  │  output files)│  │  bridge LLM) │  │  + path valid)│ │
  │  └──────────────┘  └──────────────┘  └───────────────┘ │
  │                                                          │
  │  ┌──────────────┐  ┌──────────────┐                    │
  │  │ tagRegistry   │  │ wikilinkRes-  │                    │
  │  │    .mjs       │  │  olver.mjs   │                    │
  │  │ (pure: canon  │  │ (pure: validate                   │
  │  │  tag list)    │  │  against catalog)                  │
  │  └──────────────┘  └──────────────┘                    │
  └─────────────────────────────────────────────────────────┘
                          │
                          ▼
  ┌─────────────────────────────────────────────────────────┐
  │              EXISTING SHARED LIB                         │
  │  lib/json-io.mjs  lib/spawn-bridge.mjs  lib/output.mjs  │
  └─────────────────────────────────────────────────────────┘
```

### Eng findings accepted (17)

| # | Section | Finding | Severity | Fix |
|---|---------|---------|----------|-----|
| 1.1 | Arch | `_catalog.json` merge conflicts | High | Gitignore derived artifacts, regenerate on demand |
| 1.2 | Arch | No catalog schema version | Medium | Add `schema_version: 1` field |
| 1.4 | Arch | No stop-word filtering | Medium | 50-word hardcoded list in Phase 1 |
| 1.5 | Arch | runPhase0 integration complexity | Medium | Separate pre-Phase-0 function with own try/catch |
| 2.1 | Quality | YAML parser unspecified | High | Custom limited parser (key:value only), tests for edges |
| 2.2 | Quality | Status filtering missing from search() | Medium | Add statusFilter param or pre-filter in wikiRetrieval |
| 2.3 | Quality | Concurrent reindex+compile race | Medium | Atomic writes: tmp + rename |
| 2.5 | Quality | Slug collision on dedup | Low | Include source key: `login-flow-BCIN-2681.md` |
| 3.1 | Tests | No test for run.sh CLI router | High | Bash subprocess tests |
| 3.2 | Tests | No E2E pipeline test | High | Integration test: collect→compile→reindex→retrieve |
| 3.3 | Tests | Staleness check untested | Medium | Controlled utimes, document git limitation |
| 3.4 | Tests | Wikilink resolve, no catalog | Medium | Test: no catalog → broken[], don't throw |
| 3.5 | Tests | Telemetry format untested | Low | Specify log path, test format |
| 4.1 | Security | tar.gz path traversal | Critical | Validate all entries within knowledge/. Phase 4 hard req. |
| 4.2 | Security | LLM frontmatter injection | High | Whitelist frontmatter fields, validate paths |
| 4.3 | Security | Prompt injection via search_text | Medium | Document wiki as untrusted in consumer prompts |
| 4.4 | Security | CLI argument validation | Medium | Allowlist skills, regex for keys |
| 5.1 | Complexity | "Zero deps" misleading | High | Clarify: zero at retrieval time. Custom parser at index. |
| 5.3 | Complexity | mtime staleness unreliable | Medium | SHA-256 content hash instead. 10 lines. |
| 5.5 | Complexity | `skills/*/*` gitignore fragility | High | Add `!skills/strategy-knowledge/` negation |
| 5.6 | Complexity | raw/ subdirs not pre-existing | Low | rawCollector creates on demand |

### Eng findings deferred (5)

| # | Finding | Why deferred | Tracked |
|---|---------|-------------|---------|
| 1.3 | Field boosting in keyword search | <50 articles = fine. P3 pragmatic. | TODOS.md |
| 1.6 | Async compile --all | Phase 4 feature. P3 pragmatic. | TODOS.md |
| 2.4 | .collected manifest for scan bounding | <50 runs = fast. Phase 2 polish. | TODOS.md |
| 5.2 | Incremental reindex | <50 articles = fast. Hash-based at 200+. | TODOS.md |
| 5.4 | --lenient compile flag | Phase 4 polish. P3 pragmatic. | TODOS.md |

## Eng Review — Test Coverage

```
CODE PATH COVERAGE — strategy-knowledge
═══════════════════════════════════════════════════════════════

[+] scripts/lib/tagRegistry.mjs
    ├── getCanonicalTags()
    │   └── [PLANNED] Unit test — pure function, returns frozen array
    └── isValidTag(tag)
        └── [PLANNED] Unit test — true/false for known/unknown tags

[+] scripts/lib/articleFrontmatter.mjs
    ├── parse(mdString)
    │   ├── [PLANNED] Unit — valid frontmatter + body
    │   ├── [PLANNED] Unit — empty frontmatter (just ---)
    │   ├── [PLANNED] Unit — missing closing ---
    │   ├── [PLANNED] Unit — --- inside body content
    │   ├── [PLANNED] Unit — colons in values
    │   ├── [PLANNED] Unit — tags with special chars [C++, .NET]
    │   └── [PLANNED] Unit — no frontmatter at all
    └── serialize(frontmatter, body)
        └── [PLANNED] Unit — roundtrip parse→serialize→parse

[+] scripts/lib/keywordSearch.mjs
    ├── tokenize(text)
    │   ├── [PLANNED] Unit — Unicode tokens (/[\p{L}\p{N}-]+/gu)
    │   ├── [PLANNED] Unit — empty string → []
    │   └── [PLANNED] Unit — stop words filtered
    └── search(catalog, query, limit, statusFilter)
        ├── [PLANNED] Unit — ranked results by score
        ├── [PLANNED] Unit — tie-breaking by term count (secondary sort)
        ├── [PLANNED] Unit — status filtering (reviewed vs draft vs all)
        ├── [PLANNED] Unit — empty catalog → []
        ├── [PLANNED] Unit — no matches → []
        └── [PLANNED] Unit — limit respected

[+] scripts/lib/catalogBuilder.mjs
    ├── buildCatalog(knowledgeDir)
    │   ├── [PLANNED] Unit — builds from article directory
    │   ├── [PLANNED] Unit — skips malformed articles (warns)
    │   ├── [PLANNED] Unit — schema_version field present
    │   └── [PLANNED] Unit — content hash for staleness
    └── catalogEntry(articlePath, frontmatter, body)
        └── [PLANNED] Unit — search_text construction

[+] scripts/lib/indexRenderer.mjs
    └── renderIndex(catalog)
        └── [PLANNED] Unit — markdown table output

[+] scripts/lib/wikilinkResolver.mjs
    └── resolveWikilinks(body, catalog)
        ├── [PLANNED] Unit — valid links resolved
        ├── [PLANNED] Unit — broken links → broken[]
        └── [PLANNED] Unit — no catalog → all links broken, no throw

[+] scripts/lib/wikiRetrieval.mjs
    ├── retrieve(knowledgeDir, query, opts)
    │   ├── [PLANNED] Unit — returns ranked articles
    │   ├── [PLANNED] Unit — staleness check via content hash
    │   └── [PLANNED] Unit — telemetry JSON log written
    └── staleness detection
        ├── [PLANNED] Unit — stale catalog detected → warning
        └── [PLANNED] Unit — fresh catalog → no warning

[+] scripts/lib/rawCollector.mjs
    ├── collect(outputDir, source, runKey, rawDir)
    │   ├── [PLANNED] Unit — copies relevant files
    │   ├── [PLANNED] Unit — creates subdirs on demand
    │   └── [PLANNED] Unit — validates --source against allowlist
    └── scan(outputDir, rawDir)
        └── [PLANNED] Unit — discovers uncollected runs

[+] scripts/lib/articleCompiler.mjs
    └── compile(rawDir, knowledgeDir, opts)
        ├── [PLANNED] Unit — produces article with status: draft
        ├── [PLANNED] Unit — whitelist frontmatter fields
        ├── [PLANNED] Unit — atomic write (tmp + rename)
        ├── [PLANNED] Unit — source key in slug
        └── [PLANNED] Unit — invalid LLM output → error, raw preserved

[+] scripts/lib/exportImport.mjs (Phase 4)
    ├── exportKnowledge(knowledgeDir, outPath)
    │   └── [PLANNED] Unit — tar.gz creation
    └── importKnowledge(tarPath, knowledgeDir)
        ├── [PLANNED] Unit — path traversal blocked (../  rejected)
        ├── [PLANNED] Unit — symlinks rejected
        └── [PLANNED] Unit — only domain/ + operational/ accepted

[+] scripts/run.sh
    └── [PLANNED] Bash subprocess test
        ├── [PLANNED] reindex routes correctly
        ├── [PLANNED] retrieve routes correctly
        ├── [PLANNED] collect routes correctly
        ├── [PLANNED] compile routes correctly
        ├── [PLANNED] unknown command → exit 1
        └── [PLANNED] missing args → exit 1

[+] lib/wiki-retrieval.mjs (shared facade)
    └── [PLANNED] Unit — calls wikiRetrieval, returns results

INTEGRATION TESTS
═══════════════════════════════════════════════════════════════
[+] Pipeline integration
    └── [PLANNED] [→E2E] collect→compile→reindex→retrieve with fixture data

LLM/PROMPT TESTS
═══════════════════════════════════════════════════════════════
[+] Compile prompt template
    └── [PLANNED] [→EVAL] Compile produces valid article from fixture raw input

─────────────────────────────────────────────
COVERAGE: 0/50+ paths tested (0% — all new code)
QUALITY: All [PLANNED] — no existing tests
GAPS: 50+ paths need tests
  Unit tests: ~45 paths
  E2E: 1 pipeline integration test
  EVAL: 1 compile prompt eval
─────────────────────────────────────────────
```

## Eng Review — Failure Modes Registry

| Codepath | Failure Mode | Test? | Error Handling? | User Visible? | Gap? |
|----------|-------------|-------|-----------------|---------------|------|
| `reindex` → read articles | Malformed YAML frontmatter | Planned | Yes (skip + warn) | Warning in CLI output | — |
| `reindex` → write catalog | Disk full / permission error | No | Needs try/catch | Silent fail | **GAP** |
| `retrieve` → read catalog | `_catalog.json` missing | Planned | Planned (return []) | Empty results | — |
| `retrieve` → staleness check | Hash mismatch after git pull | Planned | Warning logged | Warning in output | — |
| `collect` → copy files | Source output dir missing | Planned | Error exit | CLI error message | — |
| `collect` → validate source | Invalid --source arg | Planned | Allowlist check | CLI error message | — |
| `compile` → LLM call | LLM timeout (120s) | No | spawn-bridge timeout | CLI error, raw preserved | — |
| `compile` → LLM output | Invalid frontmatter from LLM | Planned | Reject + preserve raw | CLI error | — |
| `compile` → write article | Race with concurrent reindex | Planned | Atomic write | — | — |
| `compile` → write article | Slug collision | Planned | Numeric suffix with source key | — | — |
| Consumer → wiki retrieval | skill's `knowledge/` missing | No | Needs try/catch | Silent (no wiki context) | **GAP** |
| Consumer → wiki retrieval | Empty results for query | Planned | Returns [] | No wiki context injected | — |
| `import` → extract tar.gz | Path traversal attack | Planned | Validate within knowledge/ | Reject import | — |
| `import` → extract tar.gz | Symlink attack | Planned | Reject symlinks | Reject import | — |
| `import` → merge articles | Article name collision | No | Last-writer-wins | Silent overwrite | **GAP** |

**Critical gaps (3):**
1. `reindex` disk full: add try/catch around `writeJson`, log error, exit non-zero
2. Consumer missing knowledge/ dir: add try/catch in `lib/wiki-retrieval.mjs`, return [] on ENOENT
3. Import name collision: log which articles were overwritten for audit trail

## Eng Review — Plan Changes Applied

Based on eng findings, these changes are incorporated into the plan:

### Key Decision updates:
- **KD2 updated:** "Pure JS keyword scorer" → "Pure JS keyword scorer with stop-word list, zero dependencies at retrieval time. Custom limited YAML parser at index time (not full js-yaml)."
- **KD7 updated:** "Compile deduplication: new article with source-key suffix" (was numeric suffix)
- **KD10 updated:** "Content hash staleness check" (was mtime)
- **KD12 (new):** `_catalog.json` and `_index.md` are gitignored, regenerated by `reindex`. Not committed.
- **KD13 (new):** Schema version field in `_catalog.json` for forward compatibility.
- **KD14 (new):** CLI argument validation: `--source` against allowlist, `--run` against key regex.
- **KD15 (new):** `.gitignore` negation for `skills/strategy-knowledge/` to avoid `git add -f` requirement.

### Phase 1 additions:
- Stop-word list (50 words) in `keywordSearch.mjs`
- Status filtering in `search()` or `wikiRetrieval.mjs`
- Content hash in `_catalog.json` for staleness detection
- `schema_version: 1` in catalog
- Bash subprocess tests for `run.sh`
- Integration test: collect→compile→reindex→retrieve

### Phase 2 additions:
- Atomic writes in `articleCompiler.mjs` (tmp + rename)
- Source key in compiled article slugs
- Whitelist frontmatter fields from LLM output
- CLI argument validation

### Phase 4 additions (hard requirements):
- tar.gz path traversal validation
- Symlink rejection
- Entry path restriction to domain/ + operational/

### Consumer integration additions:
- Wiki retrieval as separate pre-Phase-0 function (not inline in runPhase0)
- Wiki content marked as untrusted in consumer prompt context

## Eng Review — Worktree Parallelization

| Step | Modules touched | Depends on |
|------|----------------|------------|
| Phase 1a: Pure modules | skills/strategy-knowledge/scripts/lib/ (pure) | — |
| Phase 1b: I/O + CLI | skills/strategy-knowledge/scripts/ (I/O, run.sh) | 1a |
| Phase 1c: Shared facade + consumer skeleton | lib/wiki-retrieval.mjs, skills/qa-plan-orchestrator/ | 1a |
| Phase 1d: Seed articles | knowledge/ | 1a |
| Phase 2a: Collector | skills/strategy-knowledge/scripts/lib/rawCollector.mjs | 1b |
| Phase 2b: Compiler | skills/strategy-knowledge/scripts/lib/articleCompiler.mjs | 1b |

**Parallel lanes:**
- Lane A: Phase 1a → Phase 1b → Phase 2a + 2b (sequential, same skill dir)
- Lane B: Phase 1c (independent, different dirs: lib/ + qa-plan-orchestrator/)
- Lane C: Phase 1d (independent, knowledge/ dir)

**Execution order:** Launch A + B + C in parallel worktrees. Merge all. Then Phase 2a+2b in Lane A.

**Conflict flags:** Lane A and Lane B both import from `lib/` but don't modify the same files. No conflict expected.

## Eng Review — Completion Summary

- Step 0: Scope Challenge — scope accepted as-is (14 new files, 4 modified, justified by 3 consumer skills)
- Architecture Review: 6 issues found (4 accepted, 2 deferred)
- Code Quality Review: 5 issues found (4 accepted, 1 deferred)
- Test Review: diagram produced, 50+ paths identified, all planned. 3 critical gaps flagged.
- Performance Review: 2 issues found (both deferred, Phase 4 scale concerns)
- Security Review: 4 issues found (all accepted)
- Hidden Complexity: 6 issues found (4 accepted, 2 deferred)
- NOT in scope: written (9 items)
- What already exists: written (6 items)
- TODOS.md updates: 5 items deferred
- Failure modes: 3 critical gaps flagged
- Outside voice: ran (Claude subagent only, Codex unavailable)
- Parallelization: 3 lanes, 3 parallel / 1 sequential
- Lake Score: 17/22 recommendations chose complete option (77%)

## DX Review — Developer Journey Map

| Stage | Action | Current State | Target State |
|-------|--------|--------------|-------------|
| 1. Discover | Developer hears about strategy-knowledge | No routing rule, invisible | CLAUDE.md routing + SKILL.md docs |
| 2. Install | Zero install, skill is in repo | ✓ Already good | — |
| 3. Hello World | Run `init` → sample articles + reindex | 15-30min manual article writing | <60s with `init` command |
| 4. First value | `retrieve --query "prompt"` returns results | Works but output format unspecified | Table by default, `--json` flag |
| 5. Ingest | `collect` → copies raw output | Works | `scan` as separate command |
| 6. Compile | `compile` → LLM produces article | Works but failure has no retry guidance | Copy-pasteable retry command |
| 7. Browse | See all knowledge | No `list` command | `list [--type] [--tag]` command |
| 8. Consume | qa-plan-orchestrator auto-loads wiki | Silent degradation on failure | `[wiki] Loaded N articles` log line |
| 9. Share | git push/pull articles | Catalog merge conflicts | Gitignored catalog, post-merge docs |

## DX Review — Developer Empathy Narrative

*"I'm a QA engineer on the team. Someone mentioned there's a knowledge base in this repo. I look at CLAUDE.md for skill routing... nothing about knowledge. I try `/strategy-knowledge` in Claude Code... it doesn't route. I find `skills/strategy-knowledge/SKILL.md` manually, but it's a skeleton with no examples. I give up and ask my colleague.*

*Eventually I learn to run `bash scripts/run.sh retrieve --query "login"`. It prints... JSON? A table? I don't know what I'm looking at. I try to write my own article. There's no template. I look at the design doc link in the plan but I can't find it. I copy an existing article, change the content, forget to change the status from `draft`, run `reindex`, then `retrieve`... nothing. My article doesn't show up. Status filter defaults to `reviewed` only. I spend 20 minutes confused before someone tells me to edit the YAML.*

*The next day, I run qa-plan-orchestrator. It's supposed to use wiki knowledge. Did it? No log line tells me. The output looks the same as before. Maybe the feature doesn't work? Maybe it does and the articles just weren't relevant? I have no idea."*

## DX Review — Scorecard

| Dimension | Score | Key Issue |
|-----------|-------|-----------|
| 1. Getting Started | 3/10 | No `init`, TTHW 15-30min, no docs in Phase 1 |
| 2. API/CLI Ergonomics | 5/10 | Inconsistent grammar, no `--help`, no output format spec |
| 3. Error Handling | 3/10 | Errors lack remediation, warnings lack action, silent degradation |
| 4. Documentation | 3/10 | SKILL.md deferred, no lifecycle example, no article template |
| 5. Escape Hatches | 4/10 | Hardcoded paths, no env overrides, no tag customization |
| 6. Discoverability | 2/10 | No routing rule, no `list` command, invisible to Claude Code |
| 7. Feedback Loops | 3/10 | No output from reindex, no consumer status, write-only telemetry |
| 8. Upgrade Path | 5/10 | Schema version exists but no migration contract, custom YAML fragile |
| **Overall** | **3.5/10** → **7.5/10 (after fixes)** | 21 accepted fixes bring this to production-ready DX |

## DX Review — TTHW Assessment

| Metric | Current | Target |
|--------|---------|--------|
| Time to Hello World | 15-30 min (manual article writing) | <60 seconds (`init` command) |
| Time to First Value | 20-35 min (write + reindex + retrieve) | <90 seconds (init + retrieve) |
| Time to Full Loop | ~45 min (write + collect + compile + reindex) | ~5 min (collect + compile + reindex + retrieve) |

## DX Review — Implementation Checklist

### Phase 1 additions (from DX review):
- [ ] `init` command: scaffolds knowledge/, sample articles, runs reindex
- [ ] `list` command: projection over catalog, `--type` and `--tag` filters
- [ ] `scan` as separate command (not `collect --scan`)
- [ ] `--help` flag + usage banner on no args
- [ ] `retrieve` default table output + `--json` flag
- [ ] Minimal complete SKILL.md with usage, examples, env vars
- [ ] `knowledge/_template.md` article template
- [ ] Lifecycle example (4-command copy-paste block)
- [ ] `KNOWLEDGE_DIR` env var override
- [ ] Default retrieval includes draft+reviewed (excludes deprecated only)
- [ ] `reindex` prints summary: "Indexed N (X new, Y warnings)"
- [ ] Consumer injection logging: `[wiki] Loaded N articles` or `[wiki] No knowledge: reason`
- [ ] Error message contract: what + cause + fix command
- [ ] Staleness warning includes "Run reindex to update"
- [ ] Compile failure prints copy-pasteable retry command
- [ ] Facade defaults repoRoot from import.meta.url
- [ ] Facade exports only loadRelevantKnowledge (advisory helper in skill dir)
- [ ] Post-merge documentation + hook example
- [ ] CLAUDE.md routing rule for strategy-knowledge

### Taste decision (at gate):
- [ ] YAML parser: custom limited subset vs js-yaml dependency

## DX Review — Consensus Table

```
DX DUAL VOICES — CONSENSUS TABLE:
═══════════════════════════════════════════════════════════════
  Dimension                           Claude  Codex  Consensus
  ──────────────────────────────────── ─────── ─────── ─────────
  1. Getting started < 5 min?          FAIL    N/A    [subagent-only]
  2. API/CLI naming guessable?         PARTIAL N/A    [subagent-only]
  3. Error messages actionable?        FAIL    N/A    [subagent-only]
  4. Docs findable & complete?         FAIL    N/A    [subagent-only]
  5. Upgrade path safe?                PARTIAL N/A    [subagent-only]
  6. Dev environment friction-free?    OK      N/A    [subagent-only]
═══════════════════════════════════════════════════════════════
```

## DX Review — Completion Summary

- DX Initial Score: 3.5/10
- DX Target Score (after fixes): 7.5/10
- TTHW Current: 15-30 min → Target: <60 seconds
- Findings: 27 total (3 critical, 10 high, 11 medium, 3 low)
- Accepted: 21, Deferred: 5, Taste: 1
- Critical gaps: init command, consumer status logging, routing rule
- Outside voice: Claude subagent only, Codex unavailable

<!-- AUTONOMOUS DECISION LOG -->
## Decision Audit Trail

| # | Phase | Decision | Classification | Principle | Rationale | Rejected |
|---|-------|----------|---------------|-----------|-----------|----------|
| 1 | CEO | Add `status: draft/reviewed/deprecated` to frontmatter | Mechanical | P1 completeness | Prevents garbage-in-garbage-out. 20 lines of code. | — |
| 2 | CEO | Make `collect` automatic (opt-out), keep `compile` advisory | Mechanical | P6 action + P5 explicit | collect is zero-LLM, zero-cost. compile needs human intent. | — |
| 3 | CEO | Merge Phase 1 + Phase 3 skeleton (consumer integration) | Mechanical | P2 boil lakes | First usable moment is auto-injection, not CLI retrieval. 3 diffs, < 1 day. | — |
| 4 | CEO | Knowledge packs take precedence over wiki at consumer level | Mechanical | P5 explicit | Curated > emergent. Define priority now, don't leave ambiguous. | — |
| 5 | CEO | Defer "extending knowledge packs" alternative analysis | Mechanical | P3 pragmatic | Answer is clear: packs per-feature, wiki cross-feature. Different use cases. | Alt: Add to design doc |
| 6 | CEO | Acknowledge platform risk, no plan change | Mechanical | P3 pragmatic | Articles are portable markdown. Any future system can consume them. | — |
| 7 | CEO | Add retrieval telemetry (structured JSON log) | Mechanical | P1 completeness | Feedback loop for knowing if the system works. | — |
| 8 | CEO | Add catalog staleness check in wikiRetrieval.mjs | Mechanical | P5 explicit | Simple mtime comparison prevents silent stale results. | — |
| 9 | CEO | Defer keyword search eval set to TODOS.md | Mechanical | P3 pragmatic | Over-engineering for Phase 1. Note the idea for later. | — |
| 10 | CEO | Defer knowledge/ submodule extraction | Mechanical | P3 pragmatic | 100+ articles is months away. Name the decision point, don't over-engineer. | — |
| 11 | Eng | Gitignore `_catalog.json` + `_index.md`, regenerate on demand | Mechanical | P5 explicit | Derived artifacts shouldn't be committed. Eliminates merge conflicts. 2 lines. | Commit to git |
| 12 | Eng | Add `schema_version: 1` to `_catalog.json` | Mechanical | P1 completeness | Contract test between facade and catalog. 5 lines. | — |
| 13 | Eng | Defer field boosting in keyword search | Mechanical | P3 pragmatic | <50 articles = fine. Add to TODOS.md for 100+ articles. | Implement now |
| 14 | Eng | Add 50-word stop-word list to keyword search | Mechanical | P5 explicit | 10 lines, dramatic precision improvement. Phase 1 work. | Defer |
| 15 | Eng | Wiki retrieval as separate pre-Phase-0 function | Mechanical | P5 explicit | Clean separation from stateful runPhase0(). Own try/catch, fail silently. | Inline in Phase 0 |
| 16 | Eng | Defer async compile --all | Mechanical | P3 pragmatic | Phase 4 feature. Document sequential behavior. | Implement now |
| 17 | Eng | Custom limited YAML parser (not full js-yaml) | Mechanical | P5 explicit | Only key:value between `---`. Tests for every edge case. No new deps. | Use js-yaml |
| 18 | Eng | Add statusFilter to search() or pre-filter in wikiRetrieval | Mechanical | P1 completeness | Plan says "reviewed by default" but search() has no status param. Fix now. | — |
| 19 | Eng | Atomic article writes (tmp + rename) | Mechanical | P5 explicit | Prevents partial reads during concurrent reindex+compile. 5 lines. | — |
| 20 | Eng | Defer .collected manifest for scan bounding | Mechanical | P3 pragmatic | <50 runs = fast scan. Phase 2 polish. | Implement now |
| 21 | Eng | Include source key in compiled article slugs | Mechanical | P5 explicit | `login-flow-BCIN-2681.md` not `login-flow-2.md`. Disambiguates. | Numeric suffix |
| 22 | Eng | Add bash subprocess tests for run.sh | Mechanical | P1 completeness | CLI router untested = silent breakage. Standard practice per CLAUDE.md. | — |
| 23 | Eng | Add integration test: collect→compile→reindex→retrieve | Mechanical | P1 completeness | Unit tests pass but pipeline breaks on format changes. One test, fixture data. | — |
| 24 | Eng | Test catalog staleness with controlled utimes | Mechanical | P1 completeness | Key decision untested. Document git checkout limitation. | — |
| 25 | Eng | Test wikilink resolution against missing catalog | Mechanical | P1 completeness | Edge case: no catalog → all wikilinks returned as broken, don't throw. | — |
| 26 | Eng | Test retrieval telemetry format + specify log location | Mechanical | P1 completeness | Key decision untested. Specify path + rotation. | — |
| 27 | Eng | tar.gz path traversal validation (Phase 4 req) | Mechanical | P1 completeness | Security critical. Validate all entries resolve within knowledge/. Non-optional. | — |
| 28 | Eng | Whitelist frontmatter fields from LLM compile output | Mechanical | P1 completeness | LLM can produce arbitrary fields. Validate against schema. | Trust LLM |
| 29 | Eng | Document wiki content as untrusted in consumer prompts | Mechanical | P5 explicit | Indirect prompt injection vector. Sandbox in prompt context. | — |
| 30 | Eng | Validate CLI --source and --run arguments | Mechanical | P5 explicit | Path construction from user input. Allowlist skills, regex for keys. | — |
| 31 | Eng | Clarify "zero deps" = zero at retrieval time | Mechanical | P5 explicit | Custom YAML parser at index time. Update plan language to be precise. | — |
| 32 | Eng | Defer incremental reindex to TODOS.md | Mechanical | P3 pragmatic | <50 articles = fast. Hash-based change detection at 200+. | Implement now |
| 33 | Eng | Replace mtime staleness check with content hash | Mechanical | P5 explicit | SHA-256 of article paths. 10 lines, 100% reliable vs mtime fragility. | Keep mtime |
| 34 | Eng | Defer --lenient compile flag to Phase 4 | Mechanical | P3 pragmatic | Auto-correct is polish. Phase 1: strict + clear error messages. | Implement now |
| 35 | Eng | Add `!skills/strategy-knowledge/` to .gitignore | Mechanical | P5 explicit | Without this, every file needs `git add -f`. Error-prone for contributors. | Keep git add -f |
| 36 | Eng | rawCollector creates subdirs on demand via mkdirSync | Mechanical | P6 action | No pre-existing directory structure needed. Standard pattern. | — |
| 37 | DX | Add `init` command (scaffolds knowledge/ + sample articles + reindex) | Mechanical | P6 action + P2 | TTHW drops from 15-30min to <60s. Phase 1. | — |
| 38 | DX | Log `[wiki] Loaded N articles` or `[wiki] No knowledge loaded: reason` | Mechanical | P5 explicit | Silent degradation is the worst DX failure. 1 line per consumer. | — |
| 39 | DX | Add routing rule for strategy-knowledge to CLAUDE.md | Mechanical | P1 completeness | Unrouted skill = invisible skill in Claude Code. | — |
| 40 | DX | `--help` flag and usage banner on no args (Phase 1) | Mechanical | P5 explicit | Standard CLI behavior. | — |
| 41 | DX | Minimal complete SKILL.md in Phase 1 (not Phase 4) | Mechanical | P1 completeness | Undocumented skill = unusable skill. | Defer to Phase 4 |
| 42 | DX | Error message contract: what + cause + fix command | Mechanical | P5 explicit | Actionable errors. 1 line per error path. | — |
| 43 | DX | Staleness warning includes "Run reindex to update" | Mechanical | P5 explicit | Warning without action = useless warning. | — |
| 44 | DX | Copy-paste lifecycle example in docs | Mechanical | P1 completeness | 4-command block showing collect→compile→reindex→retrieve. | — |
| 45 | DX | `KNOWLEDGE_DIR` env var override, default ${repoRoot}/knowledge | Mechanical | P5 explicit | 2 lines. Closes open question from design doc. | Hardcoded |
| 46 | DX | Default retrieval includes draft+reviewed, excludes deprecated only | Mechanical | P5 explicit | Draft articles invisible by default = broken compile→use loop. | Keep reviewed-only |
| 47 | DX | Compile failure prints copy-pasteable retry command | Mechanical | P5 explicit | Failure→recovery path must be explicit. | — |
| 48 | DX | Catalog rebuilt, facade checks schema_version, throws on unknown | Mechanical | P5 explicit | Migration contract: catalog is derived, never migrated. | — |
| 49 | DX | Defer article_version frontmatter field | Mechanical | P3 pragmatic | Format stable in Phase 1. Add when first breaking change. | Implement now |
| 50 | DX | YAML parser: custom limited (scalars + flow seq + block seq), explicitly scoped | Taste → RESOLVED | P5 explicit | Custom subset with exhaustive tests. Zero deps. User approved. | js-yaml |
| 51 | DX | Make `scan` a separate command (not `collect --scan`) | Mechanical | P5 explicit | Inconsistent grammar. `scan` is different operation from `collect`. | Keep as flag |
| 52 | DX | `retrieve` default table output + `--json` flag | Mechanical | P5 explicit | CLI hello-world needs human-readable output. | — |
| 53 | DX | Facade defaults repoRoot from import.meta.url | Mechanical | P5 explicit | Don't force callers to do plumbing. Same pattern as output.mjs. | — |
| 54 | DX | Ship `knowledge/_template.md` article template | Mechanical | P1 completeness | Article format is specified only in design doc. | — |
| 55 | DX | Defer custom tag override file | Mechanical | P3 pragmatic | Hardcoded list fine for one repo. Add when multi-repo. | Implement now |
| 56 | DX | Defer compile prompt override | Mechanical | P3 pragmatic | Phase 4 polish. | Implement now |
| 57 | DX | Advisory message includes both slash command and bash | Mechanical | P5 explicit | Match both interaction models (Claude Code + terminal). | — |
| 58 | DX | Add `list` command (projection over catalog) | Mechanical | P6 action | Trivial, enables discovery. Phase 1. | — |
| 59 | DX | Defer `stats` command for telemetry | Mechanical | P3 pragmatic | Keep log for debugging. Stats command Phase 4. | Implement now |
| 60 | DX | `reindex` prints summary: "Indexed N (X new, Y warnings)" | Mechanical | P5 explicit | Zero-output command = zero feedback. | — |
| 61 | DX | Document post-merge: "run reindex". Include hook example. | Mechanical | P5 explicit | Gitignored catalog needs rebuild trigger. | — |
| 62 | DX | Keep buildAdvisoryMessage in skill dir, not shared facade | Mechanical | P5 explicit | Facade exports only loadRelevantKnowledge. Clean API surface. | — |
| 63 | DX | Defer JSON Schema for _catalog.json | Mechanical | P3 pragmatic | Not needed Phase 1. | Implement now |

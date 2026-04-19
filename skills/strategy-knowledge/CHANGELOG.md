# Changelog

## Upgrade conflict resolution

- `_catalog.json` and `_index.md` are now gitignored and regenerate on demand. `retrieve` auto-rebuilds when the catalog is missing or its `content_hash` no longer matches the articles on disk.
- `qa-skills update` stashes local edits, pulls, and pops — preserving article edits across upgrades. Concurrent edits on the same article surface as standard git conflict markers with resolution guidance in the output.
- `qa-skills update` runs `reindex` after a successful pull so the first retrieve doesn't pay the rebuild cost.

## 0.2.0 — 2026-04-14

### Added

- **Phase 2: Ingest pipeline** — end-to-end collect → compile → reindex → retrieve workflow
- `rawCollector.mjs` — copies source skill output `.md` files into `knowledge/raw/<source>/<run>/`, validates source allowlist and Jira key format, mirrors `context/` subdirectory
- `articleCompiler.mjs` — LLM synthesis (via SPAWN_BRIDGE) of raw files into wiki articles; whitelists frontmatter fields; forces `status: draft`; atomic writes; validates `source_files` for path traversal; truncates oversized inputs (>6000 words)
- `advisory.mjs` — pure function returning advisory message for collect/compile commands
- `cmd-collect.mjs` — CLI command: `run.sh collect --source <skill> --run <key>`
- `cmd-compile.mjs` — CLI command: `run.sh compile --source <skill> --run <key>`, includes retry command on error
- `run.sh` — wired `collect` and `compile` commands; updated usage banner with SPAWN_BRIDGE documentation
- Advisory hooks in `qa-plan-orchestrator/scripts/lib/runPhase.mjs` (after phase7), `qa-browser-test/scripts/lib/runStage.mjs` (after learning stage), and `defects-analysis/scripts/phase1.sh` (single-key runs only)
- 31 new tests (12 rawCollector + 19 articleCompiler); integration suite extended with Phase 2 pipeline scenarios; run-sh tests made self-contained with seeded temp catalogs

### Fixed

- `readRawFiles()` in `articleCompiler.mjs` now reads `context/` subdirectory files, matching rawCollector behavior
- `cmd-reindex.mjs` write operations wrapped in try/catch for disk-full/permissions errors
- Advisory dynamic imports in `runPhase.mjs` and `runStage.mjs` wrapped in try/catch to prevent advisory absence from causing parent skill exit non-zero
- `phase1.sh` advisory hook gated to single-key runs where `RUN_KEY` is a valid Jira key
- `run-sh.test.mjs` retrieve/list tests now seed self-contained temp catalogs instead of depending on the gitignored `knowledge/_catalog.json`

## 0.1.0 — Initial release

- Phase 1: catalog builder, index renderer, keyword search, wiki retrieval, wikilink resolver, tag registry, article frontmatter parser
- CLI commands: `reindex`, `retrieve`, `list`, `init`, `scan`

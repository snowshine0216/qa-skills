# fix-script-failure learnings store

File-based experience store consumed by `wdio-fix-planner`, `wdio-verify`,
and the orchestrator iteration loop. See
`docs/superpowers/specs/2026-05-07-fix-experience-store-design.md` for design.

## Layout
- `patterns/<category>/<slug>.md` — actionable knowledge, one file per recognized failure pattern.
- `cases/<date>__<TC>__<status>__<sha7>.md` — append-only raw experience, one per fix run.
- `index.json` — derived; rebuilt lazily on read when any pattern file is newer than the index.
- `config.json` — tunables: dedup thresholds, retrieval top-K, score weights.

## Adding a pattern by hand
1. Drop a new file under `patterns/<category>/<slug>.md` with the frontmatter schema
   in §4.1 of the design doc.
2. No reindex needed — the next `bin/learnings-search` call rebuilds `index.json` lazily.
3. To force a rebuild: `node skills/fix-script-failure/bin/learnings-reindex`.

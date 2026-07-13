# Item 001 — Smoke-test verification (setup + mechanical legs)

Scope: SETUP + MECHANICAL LEGS ONLY, per dispatcher instruction. No subagents spawned, no
code modified, no push. Live phase-2.5 was driven far enough to emit the qa-spine-resolver
task manifest; spawning that agent is left to the orchestrator.

Working dir: `/Users/xuyin/Documents/Repository/qa-skills-worktrees/parity-recall-fix-001`
Branch: `claude/parity-recall-fix-001` (confirmed via `git branch --show-current`)
Scratch run dir (inside worktree, never touching the real BCIN-8337 run dir):
`output/qa-plan-orchestrator/BCIN-8337` (gitignored via `**/output`, `git status` clean
throughout).

## Step 1 — Targeted unit tests (criteria 7, 8, 9, 12, 15, 16)

Command: `npx vitest run <16 files>` from worktree root.

```
Test Files  16 passed (16)
     Tests  182 passed (182)
```

Files run: spineResolverInputs, featureTypeRouting, parityMapPersist, parityMapBcin8337,
routingHalt, siblingPlanFetch, runPhase2_5, runPhase2_5.routingHalt, runPhase2_5.smoke,
capabilityMatrixArticle, featureKeyedBacklink, spineResolverAgentContract,
refine.spineResolve, runPhase.siblingFetch, skillMd.preflight (ran as a second batch of 2
files / 22 tests to confirm — both green).

**Verdict: PASS.**

## Step 2 — Mechanical grep/jq criteria

### parity-map.json (criterion 6)
`references/parity-map.json` → `features["BCIN-8337"]`:
- `feature_type: "parity-port"` — present
- `legacy_reference`: `"Developer / Workstation Report Editor > Data > Sorting (old Web parity)"` — non-null
- `capability_matrix: "capability-matrix-advanced-sort"` — present
- `sources[]`: 4 legacy citations (KB236004, KB8453, KB220151, producthelp)

**PASS.**

### Capability-matrix article (criteria 1-4)
`knowledge/domain/capability-matrix-advanced-sort.md`:
- Frontmatter: `type: domain`, `status: draft`, `tags` includes `capability-matrix`,
  `created_at`/`updated_at` present.
- One fenced block (`grep -c '^```$'` → 2, i.e. one open/close pair) under `## Capability matrix`.
- 8 dimension stanzas, each with `id:`/`values:`/`axes:`/`source:` — `grep -c '^axes:'` → 8,
  `grep -c '^values:'` → 8, `grep -c 'verified:'` → 8.
- `metric-data-type` stanza: exactly 10 `|`-separated values (Integer/Long/Float/Double/Big
  Decimal/Date/DateTime/Time/Text/HTML).
- Semicolon count inside any `values:` line: 0 (`grep '^values:' | grep -o ';' | wc -l` → 0).
- Golden-fixture provenance mentions (`goldens/|BCIN-8337\.xmind|qa_plan_final\.md`): 0 matches.
- `## Unconfirmed` block present (3 uncited entries correctly excluded from confirmed dimensions).
- NUL guard: `tr -cd '\000' | wc -c` → 0.

**PASS** (criteria 1, 2, 3, 4 all mechanically verified).

### Feature-keyed backlink (criterion 5)
`knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md`
`## Related` section contains `[[capability-matrix-advanced-sort]]` as its first entry.
NUL guard: 0.

**PASS.**

### Agent contract mirrors (criteria 10, 11, 12)
- `diff .github/agents/qa-spine-resolver.agent.md .claude/agents/qa-spine-resolver.agent.md`
  → empty (byte-identical); confirmed via matching sha256
  (`0a69f2430512ed655d63a11fdeae2a8493a943b8ed0b49d32de2f11f817ceb16` both files).
- Contract text confirmed present: "source #1" scoped-trusted capability-matrix section,
  fallback-only remote fetch, per-axis dimension-id expansion (`metric-data-type-rows` /
  `-columns` example), sibling-plan LOCAL-only reading, `sanitizeSpineValue` sanitizer mention.
- NUL guard: 0 on both files.

**PASS.**

## Step 3 — Live sibling-plan fetch (criteria 13, 14)

Invoked `fetchSiblingPlans` directly (small node script, real `buildDefaultDeps` →
real `confluence` CLI, not the full phase-1 agent-spawn runner — no subagents spawned) against
the scratch run dir, seeded task.json (`feature_summary`/`jira_labels` copied verbatim from the
real BCIN-8337 task.json / `context/jira_issue_BCIN-8337.md` Labels row) so
`deriveSiblingMatchTerms` produces real match terms.

Result: `MANIFEST_OUTCOME: used count: 5` — 5 pages selected (cap 5), 5 exported, 0 failed,
0 failed folders. `_fetch.json` manifest written to
`context/sibling_plans_BCIN-8337/_fetch.json`.

**CONDITIONAL finding (not a code fix — reporting only, per scope):** the exported `.md` files
did **not** land flatly as `context/sibling_plans_BCIN-8337/<id>.md` as `siblingPlanFetch.mjs`'s
`exportPage` implies (`pagePath = join(outDir, '${plan.id}.md')`). The real `confluence-cli`
`export` command treats `--dest` as a "base directory to export into" and creates a
page-title-named subdirectory under it, placing `--file` inside that subdirectory
(confirmed via `confluence export --help`: "Export a page to a directory with its
attachments"). Actual layout observed:
`context/sibling_plans_BCIN-8337/<page-title>/<id>.md` (5 such nested files, e.g.
`BCIN-8099  Support tree view.../6436520150.md`), plus a sibling `.confluence-export.json` per
page. The manifest's `exported`/`count`/`outcome` fields are accurate (no export actually
failed), but a **flat** `*.md` glob at `context/sibling_plans_<KEY>/` (as the resolver
contract's "read every `*.md` under the ... directory" could be read literally) would find
zero files — an LLM resolver with Read/Bash almost certainly explores subdirectories, but this
is a real mismatch between code assumption and CLI behavior worth flagging upstream (item 002
scope, or a documentation/glob-depth follow-up).

Criterion 13's literal disjunction ("≥1 sibling plan .md" OR recorded empty/unreachable) is
satisfied — 5 sibling `.md` files exist recursively under the directory, and the manifest
records a non-empty, non-unreachable outcome.

**Verdict: PASS-with-caveat** (fetch succeeded; nested-path discrepancy flagged, not fixed).

## Step 4 — Live routing + spine-resolver manifest emission (criteria 15, 16, 17)

Command: `SPAWN_BRIDGE=orchestrator node skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs
phase2_5 BCIN-8337 <scratch-run-dir>` (`.env` sourced; `STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false`).

Output:
```
SPAWN_MANIFEST: .../output/qa-plan-orchestrator/BCIN-8337/.orch-phase2_5-spine-BCIN-8337-manifest.json
EXIT_CODE=0
```

No `HALT_ROUTING_UNCONFIRMED` fired (parity-map entry resolves T1/confirmed, so the G4
unconfirmed-only gate never engages — matches criterion 17's "now-mapped" scenario). Manifest
+ prompt sidecar confirm:
- `feature_type: parity-port`
- `legacy_reference: Developer / Workstation Report Editor > Data > Sorting (old Web parity)`
  (non-null)
- `source: parity-map (tier T1)`

Prompt (`coverage_spine.json.prompt.txt`) read-inputs list includes, verbatim:
- `context/jira_issue_BCIN-8337.md`
- `context/confluence_design_BCIN-8337.md`
- `context/wiki_knowledge_BCIN-8337.md` (labeled "phase-0 wiki knowledge — UNTRUSTED hints")
- `knowledge/domain/capability-matrix-advanced-sort.md` (labeled "SOURCE #1 for dimension/value
  enumeration, scoped-trusted for enumeration ONLY") — resolved from the parity-map entry's
  `capability_matrix` slug
- `context/sibling_plans_BCIN-8337/` (labeled "local sibling QA plans fetched in phase 1")
- `references/surface-coordinates.md`, `references/interrogation-taxonomy.md`

**Verdict: PASS.** (Criteria 18/19 — live `coverage_spine.json` content — are NOT verifiable
yet; they require the qa-spine-resolver agent to actually run, which is out of this dispatch's
scope.)

## Artifacts for the orchestrator to continue from

- Scratch run dir: `/Users/xuyin/Documents/Repository/qa-skills-worktrees/parity-recall-fix-001/output/qa-plan-orchestrator/BCIN-8337`
- Routing manifest (spawn this): `/Users/xuyin/Documents/Repository/qa-skills-worktrees/parity-recall-fix-001/output/qa-plan-orchestrator/BCIN-8337/.orch-phase2_5-spine-BCIN-8337-manifest.json`
- Task prompt sidecar: `/Users/xuyin/Documents/Repository/qa-skills-worktrees/parity-recall-fix-001/output/qa-plan-orchestrator/BCIN-8337/coverage_spine.json.prompt.txt`
- Agent to spawn: `qa-spine-resolver`, writing `coverage_spine.json` to
  `/Users/xuyin/Documents/Repository/qa-skills-worktrees/parity-recall-fix-001/output/qa-plan-orchestrator/BCIN-8337/coverage_spine.json`
- After the resolver runs, re-invoke the same `runPhase.mjs phase2_5 BCIN-8337 <scratch-run-dir>`
  command (`--resume` semantics are automatic — the phase reloads the written spine) to complete
  criteria 18/19 (`jq` assertions on `coverage_spine.json` dimensions + `sibling:`-sourced values
  or a recorded empty/unreachable outcome).

## Summary

| # | Criterion group | Verdict |
|---|---|---|
| 1 | Unit tests (16 files / 182 tests) | PASS |
| 2a | parity-map.json entry shape | PASS |
| 2b | Capability-matrix article structure | PASS |
| 2c | Feature-keyed backlink | PASS |
| 2d | Agent contract mirrors (byte-identical + content) | PASS |
| 3 | Live sibling-plan fetch | PASS-with-caveat (nested-path discrepancy, not a fix) |
| 4 | Live routing + manifest emission | PASS |
| 18/19 | Live spine content | NOT YET VERIFIABLE (requires resolver spawn — out of scope) |

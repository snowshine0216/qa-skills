# QA Summary PR Discovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make QA Summary discover merged implementation PRs from StrategyAgile feature children, then regenerate BCVE-8232 with complete PR evidence.

**Architecture:** Keep Jira hierarchy discovery at the Phase 1 I/O boundary and move parsing, filtering, capping, and deduplication into a focused planner-artifacts module. Feed the resulting Story/Task keys into the existing feature-context manifest, whose agent contract will use supported Jira CLI syntax and a strict child-key GitHub fallback before writing `feature_prs.json`.

**Tech Stack:** Node.js ESM, native child processes through the existing `jira-cli` wrapper, Vitest, Bash orchestration, GitHub `gh` CLI.

**Spec:** Bounded design approved by the user in this task on 2026-08-24; no separate design document.

## Global Constraints

- Follow TDD: each behavior test must fail for the expected missing behavior before production code changes.
- Enumerate only Jira `Story` and `Task` children through `parent = <feature>`, cap at 50, merge native subtasks, and deduplicate without mutation.
- Use existing `runJiraCli`; do not add credentials, HTTP clients, or duplicated Jira configuration.
- Use `jira issue view <key> --raw`; `--output json` is unsupported by the installed CLI.
- GitHub fallback accepts only PR titles whose first token matches `^<ISSUE-KEY>[;:]` and excludes closed/unmerged PRs from the final feature PR artifact.
- Keep production modules below 200 lines and functions below 50 lines.

## Context

- `skills/qa-summary/scripts/lib/planner-artifacts/phase1.mjs:147` reads only `fields.subtasks`; BCVE-8232 returns an empty array even though `parent = BCVE-8232` returns ten hierarchy children.
- `skills/qa-summary/scripts/lib/context-seeds/build_feature_context_spawn_manifest.mjs:103-107` instructs child traversal only for keys handed to it, uses unsupported `--output json`, and omits the documented GitHub fallback.
- `skills/jira-cli/references/strategyagile.md:46-66` defines the authoritative discovery chain: hierarchy children, strict child-key GitHub search, and canonical deduplication.
- The current BCVE-8232 draft is paused at human approval and incorrectly reports no GitHub PRs.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Child source | Merge hierarchy Story/Task keys with native subtasks | Replace native subtasks entirely | Low: change one pure merge function and fixtures |
| Jira boundary | Reuse `runJiraCli` and parse plain tabular child rows | Add direct Jira REST pagination inside qa-summary | Medium: replace the I/O adapter and its integration tests |
| PR fallback | Require strict title prefix and keep merged/open PRs while excluding closed PRs | Include every linked URL regardless of PR state | Low: change the agent contract and artifact validation expectations |
| Run repair | Ship code first, then archive the pending local run and regenerate from Phase 0 | Hand-edit the current `feature_prs.json` | Low, but hand-editing would not validate the actual fix |

## Assumptions & open questions

- The approved filtering rule is to include all nine merged implementation PRs found for BCVE-8232 and exclude the two closed candidates.
- Existing feature-context schema remains sufficient; PR state is used during discovery but is not added to the persisted schema.
- No open questions block implementation.

## Out of scope

- Changing defects-analysis PR discovery.
- Publishing the regenerated Confluence page without the QA Summary human approval handshake.
- Refactoring unrelated Phase 1 planner or design-context behavior.

## Steps

### Task 1: Hierarchy-aware feature child discovery

**Files:**
- Create: `skills/qa-summary/scripts/lib/planner-artifacts/featureChildren.mjs`
- Create: `skills/qa-summary/scripts/test/planner-artifacts/featureChildren.test.mjs`
- Modify: `skills/qa-summary/scripts/lib/planner-artifacts/phase1.mjs`
- Modify: `skills/qa-summary/scripts/test/planner-artifacts/phase1_feature_context.test.mjs`

**Interfaces:**
- Produces: `parseFeatureChildRows(stdout, maxChildren = 50): string[]`, `mergeFeatureChildKeys(nativeKeys, hierarchyKeys, maxChildren = 50): string[]`, and `fetchFeatureChildKeys(featureKey, deps = {}): string[]`.
- Consumes: `runJiraCli(args)` with cross-project JQL `project IS NOT EMPTY AND parent = <feature> AND type IN (Story, Task)` and tabular columns `key,type`.

- [x] Add pure tests proving Story/Task rows are accepted, Defect rows are rejected, duplicates preserve first-seen order, malformed rows are ignored, and the combined result caps at 50.

```js
expect(parseFeatureChildRows('BCVE-1\tStory\nBCVE-2\tDefect\nBCVE-3\tTask\n')).toEqual([
  'BCVE-1',
  'BCVE-3',
]);
expect(mergeFeatureChildKeys(['BCVE-1'], ['BCVE-1', 'BCVE-3'])).toEqual([
  'BCVE-1',
  'BCVE-3',
]);
```

- [x] Run `npm run test:vitest -- skills/qa-summary/scripts/test/planner-artifacts/featureChildren.test.mjs` and verify RED because the new module does not exist.
- [x] Implement the pure parser/merge functions and the injected Jira I/O boundary using immutable transforms.

```js
export function parseFeatureChildRows(stdout, maxChildren = 50) {
  return String(stdout)
    .split('\n')
    .map(parseChildRow)
    .filter((row) => row && ['Story', 'Task'].includes(row.issueType))
    .map(({ key }) => key)
    .slice(0, maxChildren);
}

export function mergeFeatureChildKeys(nativeKeys, hierarchyKeys, maxChildren = 50) {
  return [...new Set([...(nativeKeys || []), ...(hierarchyKeys || [])])].slice(0, maxChildren);
}
```

- [x] Run the focused test and verify GREEN.
- [x] Add a Phase 1 integration test whose Jira stub reports `fields.subtasks: []` but returns hierarchy children; assert the generated manifest lists those child keys and `jira_feature_meta.json` persists them.

```js
const manifest = JSON.parse(await readFile(join(runDir, 'phase1_feature_context_manifest.json')));
expect(manifest.requests[0].dispatch.args.task).toContain('BCVE-9637');
const meta = JSON.parse(await readFile(join(runDir, 'context', 'jira_feature_meta.json')));
expect(meta.subtasks).toEqual(['BCVE-9637', 'BCVE-9145']);
```

- [x] Run the Phase 1 test and verify RED because Phase 1 still uses only native subtasks.
- [x] Wire hierarchy discovery into Phase 1, merge it with native subtasks, and verify GREEN.
- [x] Commit the independently passing slice.

### Task 2: Supported Jira and strict GitHub fallback contract

**Files:**
- Modify: `skills/qa-summary/scripts/lib/context-seeds/build_feature_context_spawn_manifest.mjs`
- Modify: `skills/qa-summary/scripts/test/context-seeds/buildFeatureContextSpawnManifest.test.mjs`
- Modify: `skills/qa-summary/references/feature-context.md`

**Interfaces:**
- Consumes: deduplicated feature child keys from Task 1.
- Produces: a manifest prompt that retrieves Jira JSON with `--raw`, searches child comments/remotelinks, falls back to `gh search prs <key>`, accepts only strict title-prefix matches, uses resolved state for filtering, excludes closed PRs, and deduplicates canonical URLs.

- [x] Add prompt-behavior tests that require `--raw`, strict `^ISSUE-KEY[;:]` filtering, state-aware closed-PR exclusion, and canonical deduplication instructions.

```js
expect(prompt).toContain('jira issue view <CHILD> --raw');
expect(prompt).toContain('gh search prs "<ISSUE-KEY>"');
expect(prompt).toContain('^ISSUE-KEY[;:]');
expect(prompt).toContain('Exclude PRs whose state is closed');
```

- [x] Run `npm run test:vitest -- skills/qa-summary/scripts/test/context-seeds/buildFeatureContextSpawnManifest.test.mjs` and verify RED against the current prompt.
- [x] Update the manifest builder and active feature-context reference with the approved discovery contract.

```text
For every child key, inspect Jira comments/remotelinks first. Then run
`gh search prs "<ISSUE-KEY>"` and keep only canonical PRs whose titles start
with `^ISSUE-KEY[;:]`. Resolve PR state and exclude closed/unmerged candidates.
Deduplicate by `owner/repository#number` before writing `feature_prs.json`.
```

- [x] Run the focused test and verify GREEN.
- [x] Run both Task 1 and Task 2 suites together and verify no regression.
- [x] Commit the independently passing slice.

### Task 3: Ship and regenerate BCVE-8232

**Files:**
- Regenerated mutable artifacts under `/Users/xuyin/Documents/Repository/qa-skills/output/qa-summary/BCVE-8232/` after the code lands on `main`.

**Interfaces:**
- Consumes: shipped Phase 1 discovery code and the supplied QA plan `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCVE-8232/runs/20260819T053939Z-744b751c/qa_plan_final.md`.
- Produces: a reviewed QA Summary draft with the merged implementation PRs and a paused `awaiting_approval` task state.

- [ ] Run the ship workflow through tests, reviews, version/changelog checks, push, and PR creation.
- [ ] Merge the approved PR into `main` without bypassing protected-branch policy, then update the primary checkout.
- [ ] Preserve the incorrect pending run as a timestamped archive and start a fresh QA Summary run with the requested Confluence parent.
- [ ] Dispatch every emitted manifest, verify the regenerated `feature_prs.json` contains the approved merged PR set and excludes closed candidates, and complete automated review.
- [ ] Stop at the mandatory QA Summary human approval gate and present the regenerated draft.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Hierarchy parsing and merge behavior | `npm run test:vitest -- skills/qa-summary/scripts/test/planner-artifacts/featureChildren.test.mjs` | Exit 0, all tests pass |
| A2 | Phase 1 emits hierarchy children | `npm run test:vitest -- skills/qa-summary/scripts/test/planner-artifacts/phase1_feature_context.test.mjs` | Exit 0, all tests pass |
| A3 | Collector contract uses supported Jira and strict GitHub fallback | `npm run test:vitest -- skills/qa-summary/scripts/test/context-seeds/buildFeatureContextSpawnManifest.test.mjs` | Exit 0, all tests pass |
| A4 | Repository regression suite | `npm test` | All four gates report passed and process exits 0 |
| A5 | Regenerated PR evidence | `jq -e 'length == 9 and all(.sourceKind == "feature_change")' /Users/xuyin/Documents/Repository/qa-skills/output/qa-summary/BCVE-8232/context/feature_prs.json` | Exit 0 |
| A6 | Closed PR candidates excluded | `jq -e 'all(.url != "https://github.com/mstr-kiai/productstrings/pull/16448" and .url != "https://github.com/mstr-kiai/mstr-agent-coding/pull/42")' /Users/xuyin/Documents/Repository/qa-skills/output/qa-summary/BCVE-8232/context/feature_prs.json` | Exit 0 |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Regenerated Code Changes Summary | Open the regenerated QA Summary draft | Nine merged feature PRs appear with correct repository, URL, type, and non-fabricated risk/notes; the no-PR placeholder is absent | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-summary/BCVE-8232/drafts/BCVE-8232_QA_SUMMARY_DRAFT.md` |
| E2 | Approval boundary | Inspect `task.json` after Phase 4 | `overall_status` is `awaiting_approval`; no new publish timestamp is present | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-summary/BCVE-8232/task.json` |

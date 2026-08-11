# Stage 3 Task 2 — Generator workspace and answer-key firewall

## Scope

Implemented the Task 2-owned generator workspace and answer-key firewall modules plus focused Vitest coverage. No benchmark trial, retrieval, evaluation, sibling-plan work, Stage 4 work, or integration PR was run.

## RED / GREEN evidence

### RED 1 — missing modules

Command:

```sh
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspace.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/answerKeyFirewall.test.mjs
```

Result: failed as intended with two `Cannot find module` errors for `../../lib/campaign/workspace.mjs` and `../../lib/campaign/answerKeyFirewall.mjs` (0 tests collected).

### GREEN 1 — workspace creation, disposal, and firewall

The same command passed: 2 files, 5 tests.

### RED 2 — nested knowledge symlink

After adding a test that supplied a nested `/knowledge/linked-note.md` symlink through injected `walk`/`lstat`, the focused command failed as intended: the promise resolved instead of rejecting.

### GREEN 2 / refactor verification

After adding source-tree symlink validation, the focused command passed: 2 files, 6 tests.

Campaign regression command:

```sh
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign
```

Result: 8 files passed, 21 tests passed. `git diff --check` also passed.

## Delivered files

- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/workspace.mjs`
  - creates detached `--no-checkout` QPO worktrees;
  - initializes non-cone sparse checkout and applies all prescribed exclusions before checkout;
  - requires the full case/lane/trial/attempt path identity;
  - creates an independent knowledge clone below that attempt workspace;
  - rejects root and injected walked knowledge symlinks;
  - archives the knowledge diff before forced worktree removal.
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/answerKeyFirewall.mjs`
  - rejects evaluator/answer-path presence before `qpoTerminal === true`;
  - rejects symlinked evaluator/answer-set paths once terminal access is allowed.
- Focused tests in `test/campaign/workspace.test.mjs` and `test/campaign/answerKeyFirewall.test.mjs`.

## Self-review

The modules keep filesystem/git effects injected at their boundaries, return frozen public objects, validate complete attempt identity before side effects, and use command ordering that makes the sparse exclusions effective before checkout. The additions are each under 100 lines and do not alter Task 1 files.

## Commit

Delivered history range/head: `7f19e797^..f2865457` / `f2865457`.
Task-owned commits in that interleaved Stage 3 range are `7f19e797`,
`83d5d643`, `9a988b33`, `9029ed23`, and the report head `f2865457`.

## Concerns

The final campaign runner is intentionally not part of this task, so it must provide concrete `runGit`, clone/diff/archive, `lstat`, and non-following directory-walk adapters. Its knowledge walker must enumerate descendants without following symlinks for the nested-symlink protection to be meaningful.

## Fix round 1 — isolation-boundary corrections

### Behavioral RED evidence

Command:

```sh
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspace.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/answerKeyFirewall.test.mjs
```

Result: failed as intended. The workspace suite could not load because `createNoFollowWalker` did not exist. The firewall suite showed the actual boolean bypass: a caller-provided `qpoTerminal: true` resolved despite a receipt with `phase7: 'running'`; a mismatched receipt identity was not checked.

### GREEN evidence

The same focused command passed: 2 files, 6 tests. The campaign regression command passed: 8 files, 21 tests.

### Changes

- Workspace inputs now require a `generator-knowledge` snapshot and reject candidate, defect, evaluator, answer-set, and benchmark sources before any worktree command.
- All workspace, knowledge, and archive paths are constructed from a resolved output root and segment-safe identity; caller-provided attempt paths and archive paths are not accepted.
- The QPO lock must be an exact 40-character immutable object ID whose injected resolver returns exactly the same commit object.
- A required concrete no-follow walker validates source and post-clone trees; cloning and archival use explicitly named no-replace adapters.
- The firewall checks prescribed answer-bearing checkout locations beneath the created generator root and requires an injected durable terminal receipt bound to the exact identity, proving QPO, Phase 7, and the knowledge hook are terminal.
- Tests create temporary real Git repositories and filesystem trees, verifying the detached sparse checkout has the excluded answer paths physically absent, knowledge is cloned per attempt, and attempt reuse fails.

### Remaining concern

The concrete adapters remain injected because runner ownership is outside Task 2. Their contracts are now required by the public boundary; the future runner must use no-follow traversal and fail-on-existing clone/archive implementations.

## Fix round 2 — frozen-input provenance binding

### Behavioral RED evidence

```sh
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspace.test.mjs
```

Result: 5 tests ran, 2 failed as intended. A real `snapshots/approved` directory containing answer material was cloned even though its declared frozen root was different, and a real attempt-2 workspace accepted attempt 1's cloned `knowledge` directory as its source.

### GREEN evidence

```sh
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspace.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/answerKeyFirewall.test.mjs
# 2 files, 7 tests passed
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign
# 8 files, 22 tests passed
git diff --check
# exit 0
```

### Changes

- A snapshot now carries a segment-safe provenance ID, case ID, SHA-256 digest, and campaign-supplied frozen-input root.
- The boundary realpaths both source and frozen root and requires exact equality, then requires an injected immutable receipt to repeat the canonical root, digest, provenance ID, and case ID.
- Any source canonicalized beneath the campaign output root is rejected, covering workspaces, trials, evaluation, semantic, reconciliation, answer-set, and archive locations regardless of basename.
- Real filesystem tests prove both an innocuously named external answer source and a prior attempt clone are refused.

### Remaining concern

The campaign-side `verifyKnowledgeSnapshot` adapter is the trust anchor for immutable frozen-input receipt verification. It must be implemented by the campaign input-lock flow, not a generator caller; this module fail-closes when its receipt disagrees with the supplied lock fields.

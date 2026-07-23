# Issue #374 Verification and Closure Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to execute this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Verify that the already-landed issue #374 fixes remain stable on clean `origin/main`, then close the stale GitHub issue with reproducible evidence.

**Architecture:** Do not add another speculative code fix. Validate the landed Vitest 4/runtime-policy, subprocess-budget, resilient-spawn, and non-short-circuiting gate changes in an isolated checkout; only close the issue after three consecutive full-suite runs pass without worker-RPC errors. If the failure recurs, preserve the logs and keep the issue open rather than suppressing unhandled errors.

**Tech Stack:** Node.js 22+, npm, Vitest 4.1.10, Bash, Bats, GitHub CLI.

## Global Constraints

- Execute against a clean detached checkout of `origin/main`; the current local `main` is ahead of `origin/main` by two commits and is not the closure reference.
- Do not change `dangerouslyIgnoreUnhandledErrors`, rewrite exit codes, filter worker stderr, or treat a failed gate as green.
- Preserve all four `test-all.sh` gate results: JavaScript/Vitest, isolation, Bats, and cleanup-strays.
- Do not close issue #374 unless all targeted checks, both skill-local suites, and all three root soak runs pass.
- If any run fails, retain `/tmp/qa-skills-issue-374-run-*.log`, report the exact signature, and leave the issue open.

---

### Task 1: Verify the landed fix contract on clean `origin/main`

**Files:**

- Read: `package.json`
- Read: `skills/qa-plan-orchestrator/package.json`
- Read: `skills/qa-plan-gap-miner/package.json`
- Read: `vitest.config.js`
- Read: `skills/qa-plan-orchestrator/vitest.config.js`
- Read: `skills/qa-plan-gap-miner/vitest.config.js`
- Test: `skills/qa-plan-orchestrator/scripts/test/skillGovernance/vitestConfigParity.test.mjs`
- Test: `lib/tests/spawn-timeout-budget.test.mjs`
- Test: `test-support/tests/spawnResilient.test.mjs`
- Test: `test-support/tests/testRootIsolationGate.test.mjs`
- Test: `tests/bash/run-sh-help-no-nvm.bats`

**Interfaces:**

- Consumes: `origin/main` and the exact Vitest policy already landed in commits `b1bffee4`, `6a65d907`, and `05a98cf1`.
- Produces: an isolated worktree whose installed root and skill-local Vitest runtimes all resolve to `4.1.10`, plus focused regression-test evidence.

- [ ] **Step 1: Create an isolated checkout and install the three package scopes**

```bash
git fetch origin main
test ! -e /tmp/qa-skills-issue-374-verify
git worktree add --detach /tmp/qa-skills-issue-374-verify origin/main
cd /tmp/qa-skills-issue-374-verify
npm ci
npm ci --prefix skills/qa-plan-orchestrator
npm ci --prefix skills/qa-plan-gap-miner
```

Expected: the worktree is detached at the current `origin/main`; all three installs exit 0.

- [ ] **Step 2: Prove the exact runtime and configuration policy**

```bash
cd /tmp/qa-skills-issue-374-verify
node --version
node -e "const major=Number(process.versions.node.split('.')[0]); if (major < 22) { console.error('Node 22+ required'); process.exit(1) }"
node -e "for (const p of ['package.json','skills/qa-plan-orchestrator/package.json','skills/qa-plan-gap-miner/package.json']) { const pkg=require('./'+p); console.log(p, pkg.devDependencies?.vitest ?? pkg.dependencies?.vitest) }"
node -e "for (const p of ['package-lock.json','skills/qa-plan-orchestrator/package-lock.json','skills/qa-plan-gap-miner/package-lock.json']) { const lock=require('./'+p); console.log(p, lock.packages['node_modules/vitest']?.version) }"
rg -n 'maxWorkers:\s*6' vitest.config.js skills/qa-plan-orchestrator/vitest.config.js skills/qa-plan-gap-miner/vitest.config.js
if rg -n 'poolOptions|dangerouslyIgnoreUnhandledErrors' vitest.config.js skills/qa-plan-orchestrator/vitest.config.js skills/qa-plan-gap-miner/vitest.config.js; then exit 1; fi
```

Expected: Node is at least 22; every manifest and lockfile reports `4.1.10`; each config has `maxWorkers: 6`; the forbidden-option scan has no matches.

- [ ] **Step 3: Run the focused regression guards**

```bash
cd /tmp/qa-skills-issue-374-verify
npx vitest run \
  lib/tests/spawn-timeout-budget.test.mjs \
  test-support/tests/spawnResilient.test.mjs \
  test-support/tests/testRootIsolationGate.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/skillGovernance/vitestConfigParity.test.mjs
bats tests/bash/run-sh-help-no-nvm.bats
```

Expected: four Vitest files pass with 30 tests; both Bats tests pass; the Vitest banner reports `v4.1.10`.

---

### Task 2: Re-run the closure gates

**Files:**

- Read: `test-all.sh`
- Output: `/tmp/qa-skills-issue-374-qpo.log`
- Output: `/tmp/qa-skills-issue-374-gap-miner.log`
- Output: `/tmp/qa-skills-issue-374-run-1.log`
- Output: `/tmp/qa-skills-issue-374-run-2.log`
- Output: `/tmp/qa-skills-issue-374-run-3.log`

**Interfaces:**

- Consumes: the isolated, policy-verified checkout from Task 1.
- Produces: five retained logs proving standalone configuration parity and three consecutive clean root runs.

- [ ] **Step 1: Run both standalone skill suites with real pipeline exit codes**

```bash
cd /tmp/qa-skills-issue-374-verify
bash -o pipefail -c 'npm test --prefix skills/qa-plan-orchestrator 2>&1 | tee /tmp/qa-skills-issue-374-qpo.log'
bash -o pipefail -c 'npm test --prefix skills/qa-plan-gap-miner 2>&1 | tee /tmp/qa-skills-issue-374-gap-miner.log'
```

Expected: both commands exit 0 and neither log contains a worker-RPC or unhandled-error signature.

- [ ] **Step 2: Run the full four-gate suite three consecutive times**

```bash
cd /tmp/qa-skills-issue-374-verify
bash -o pipefail -c '
  for run in 1 2 3; do
    ./test-all.sh 2>&1 | tee "/tmp/qa-skills-issue-374-run-${run}.log" || exit 1
  done
'
```

Expected: all three pipelines exit 0. Each log ends with all four named gates green and `All tests passed!`.

- [ ] **Step 3: Reject missing gates and known worker-failure signatures**

```bash
cd /tmp/qa-skills-issue-374-verify
for log in /tmp/qa-skills-issue-374-run-{1,2,3}.log; do
  test "$(rg -c '^  ✅ ' "$log")" -eq 4
  rg -q 'All tests passed!' "$log"
done
if rg -n 'onTaskUpdate|Channel closed|Unhandled Error|unhandled worker' \
  /tmp/qa-skills-issue-374-qpo.log \
  /tmp/qa-skills-issue-374-gap-miner.log \
  /tmp/qa-skills-issue-374-run-{1,2,3}.log; then
  exit 1
fi
```

Expected: every root log contains exactly four green gate-summary lines; the error scan produces no matches and the script exits 0.

---

### Task 3: Close GitHub issue #374 with evidence

**Files:**

- None.

**Interfaces:**

- Consumes: all passing logs from Task 2 and the landed commits referenced in the closure comment.
- Produces: GitHub issue #374 in the closed/completed state with a concise audit trail.

- [ ] **Step 1: Confirm the issue is still open**

```bash
gh issue view 374 --repo xuyin_mstr/qa-skills --json state,url,title
```

Expected: `state` is `OPEN` before closure.

- [ ] **Step 2: Close with the measured fix and verification record**

```bash
gh issue close 374 --repo xuyin_mstr/qa-skills --reason completed --comment 'Resolved on main. PR #376 fixed the skipped-gate, subprocess-budget, help-path, and signal-kill diagnostics; follow-up commits b1bffee4, 6a65d907, and 05a98cf1 pinned all participating runtimes to Vitest 4.1.10, migrated all three configs to maxWorkers: 6, capped gap-miner, and guarded configuration parity without dangerouslyIgnoreUnhandledErrors. Fresh closure verification on origin/main passed both standalone skill suites and 3/3 full test-all.sh runs; all four gates were green in every run, with no onTaskUpdate, Channel closed, or unhandled-worker signatures.'
```

Expected: GitHub reports issue #374 closed as completed.

- [ ] **Step 3: Confirm closure and remove only the temporary worktree**

```bash
gh issue view 374 --repo xuyin_mstr/qa-skills --json state,closedAt,url
cd /Users/xuyin/Documents/Repository/qa-skills
git worktree remove /tmp/qa-skills-issue-374-verify
```

Expected: `state` is `CLOSED`, `closedAt` is populated, and the original working tree is unchanged.

## Failure Path

If any Task 2 command fails, stop before Task 3. Keep the issue open, retain the five logs, and classify the failure from the first matching line:

```bash
rg -n 'onTaskUpdate|Channel closed|Unhandled Error|unhandled worker|FAIL|failed \(exit' \
  /tmp/qa-skills-issue-374-qpo.log \
  /tmp/qa-skills-issue-374-gap-miner.log \
  /tmp/qa-skills-issue-374-run-{1,2,3}.log
```

- If the old worker-RPC signature recurs, keep issue #374 open and implement the already-defined fallback from `docs/superpowers/plans/2026-07-20-high-priority-issue-374-fixes.md`: isolate subprocess-heavy specs in a separate Vitest project with `maxWorkers: 1`, keep ordinary tests at `maxWorkers: 6`, add both as real `test-all.sh` gates, and repeat the same three-run soak.
- If a real test or non-Vitest gate fails, treat it as a separate regression; do not weaken issue #374 safeguards or change Vitest error handling.

## Completion Criteria

- Exact Vitest `4.1.10` pins and installed versions agree in all three package scopes.
- Focused issue #374 guards pass.
- Both standalone skill suites pass.
- Three consecutive root `test-all.sh` runs exit 0 with all four gates green and no worker-RPC errors.
- GitHub issue #374 is closed with the landed-fix and fresh-verification evidence.

# Handoff — knowledge dashboard reliability

## Goal

Finish, verify, ship, and merge the Knowledge Inventory dashboard reliability work described by
[the approved design](../superpowers/specs/2026-08-07-knowledge-dashboard-reliability-design.md)
and [implementation plan](../superpowers/plans/2026-08-07-knowledge-dashboard-reliability.md).
The implementation repairs promotion reads, Inventory confidence/path display, release-scoped
idempotent Sync and complete history, and a durable Retrieval feedback ledger.

## Branch + PR

- Worktree: `/Users/xuyin/.codex/worktrees/fc7b/qa-skills`
- Branch: `codex/knowledge-dashboard-reliability-design`
- Base branch: `main`
- State before this handoff commit: 32 commits ahead of `main`, clean worktree, implementation
  HEAD `ffd5a115`.
- Upstream: none.
- PR: none yet.
- The user explicitly authorized pushing, creating the PR, waiting for checks, and merging it to
  `main` after all verification gates pass.

## Environment & ports

- Node: `v25.8.1`; npm: `11.11.0`; dependencies are installed in this worktree.
- Authoritative main-checkout dashboard is already listening at
  `http://127.0.0.1:4322` (PID observed as `83278`). Do not mistake it for the feature branch.
- Port `4337` was free at handoff and is reserved by the plan for authoritative feature-branch
  endpoint verification.
- Port `61573` was free at handoff.
- Start the feature-branch dashboard from this worktree with:

  ```bash
  KNOWLEDGE_DASHBOARD_PORT=4337 node tools/knowledge-dashboard/server.mjs
  ```

- Browser evidence belongs under `output/playwright/knowledge-dashboard-reliability/`; output is
  runtime-only and must not be committed.
- SDD operational reports live under
  `.superpowers/sdd/2026-08-07-knowledge-dashboard-reliability/` and are ignored. Do not add them.

## Done (with evidence)

- [x] Approved design and executable six-task TDD plan are committed.
- [x] Evaluation promotions use exact legacy profiles, schema-v2 creation, strict internal reads,
  and per-record public diagnostics. Corrupt packet-owned apply journals no longer hide valid
  siblings.
- [x] Inventory count confidence is independent of optional failures. Inventory displays the
  dynamically confined relative `knowledge/` label; Help displays the dynamically resolved
  absolute provenance.
- [x] Sync discovers all releases, starts one release or all releases, keeps complete mixed
  legacy/schema-v4 history, and preserves effect idempotence: every accepted start is audited,
  while unchanged inputs produce stable digests and zero later writes/downloads.
- [x] Sync recovery preserves frozen targets/run IDs and has real-lock coverage for transport,
  lease-release, queue/start/target journal failures, terminal publication, reservation cleanup,
  and exactly-once recovery.
- [x] Sync reservations use exclusive random-capability markers. Forged and stale handles fail
  closed; duplicate, published, corrupt, and unexpected directories remain protected.
- [x] Retrieval feedback persists only the selected result snapshot, filters unrelated shared
  feedback events, stores complete stable Activity effects, recovers exactly once across crash
  boundaries, and renders an integrated accessible ledger in Retrieval.
- [x] Sync and Retrieval browser regressions include mixed history, filters, schema-v4 detail,
  recovery eligibility, exact evidence viewer, payload/snapshot fields, 400/409 focus retention,
  unchanged result order, and exactly-one Activity reload behavior.
- [x] Frontend quality refactor is complete: `app.js` is 173 lines,
  `dashboardJobsController.js` is a four-line composition boundary, and changed functions remain
  below 50 lines.
- [x] Final independent whole-branch SDD review approved range `09459391..ffd5a115` with no
  blocking findings. The ignored local report is
  `.superpowers/sdd/2026-08-07-knowledge-dashboard-reliability/final-review.md`.
- [x] Final-review stress evidence: duplicate-active-start test passed 10/10; server suite passed
  40/40; two consecutive dashboard suites passed 574/574.
- [x] Fresh verification immediately before handoff: dashboard suite passed 50 files / 574 tests;
  the hardcoded user-path scan returned no matches; `git diff --check 09459391..HEAD` passed.
- [x] The interrupted Playwright process from the handoff request was explicitly terminated; no
  feature-branch browser verification process was left running.

## Remaining (ordered)

- [ ] Run the complete browser matrix to completion. The previous attempt was interrupted by the
  handoff request before it produced a result:

  ```bash
  npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --reporter=dot
  ```

- [ ] Run the complete repository gate and require all four gates to pass:

  ```bash
  npm test
  ```

- [ ] Start the feature-branch dashboard on port 4337 and run the authoritative endpoint checks:
  `/api/evaluation-promotions` must return HTTP 200 with the three valid promotions and no
  store-level failure; `/api/sync-runs` must retain all five pre-existing rows, including four
  `26.08` release rows.
- [ ] Exercise the final real UI with the Playwright skill/CLI at 1440×1000 and 390×844. Capture
  and inspect:
  - `inventory-{desktop,mobile}.png`: `knowledge/`, complete count, no evaluation degradation.
  - `sync-{desktop,mobile}.png`: All releases plus discovered releases, all five rows, compact
    status/scope pills, no clipping.
  - `retrieval-feedback-{desktop,mobile}.png`: submit feedback, expand the selected snapshot,
    confirm unchanged results and one Activity mirror.
- [ ] Re-run `git status --short`, `git diff --check main...HEAD`, and the hardcoded-path scan.
- [ ] Use the `ship` skill exactly. It owns base merge, final diff review, `VERSION` bump,
  `CHANGELOG` release update, commit, push, and PR creation. Read its workflow files
  progressively rather than loading all steps at once.
- [ ] Wait for required PR checks. Then use the repository GitHub workflow to merge the PR to
  `main`; merge is explicitly authorized. Verify the merged commit on `origin/main`.
- [ ] Do not remove this worktree/branch unless separately asked.

## Deviations

- The approved six-task plan was retained, but whole-branch review required additional integration
  commits for Sync lease/reservation durability, promotion apply-journal isolation, shared feedback
  ownership, complete Activity effects, Help provenance, frontend module boundaries, and test-race
  stabilization. These fixes were necessary to satisfy the original durability and quality
  contracts rather than scope expansion.
- Task 3's first worker weakened Sync coverage; a replacement lower-cost worker restored and
  expanded it before approval.
- Implementers and task reviewers used `gpt-5.6-terra` as requested. The final whole-branch review
  used the more capable reviewer model required by the SDD workflow.
- The plan's complete browser matrix was started after fresh unit verification but was interrupted
  by the user's handoff request. It was stopped cleanly and is intentionally listed as remaining.

## Awaiting human confirmation

- Final desktop/mobile screenshots at the exact feature-branch HEAD have not yet been captured or
  visually confirmed. Settle this with the six evidence images listed under Remaining.
- The complete two-file browser matrix and full `npm test` have not completed after final HEAD;
  they are blocking coverage gaps, not optional checks.

## Gotchas & landmines

- Do not use the dashboard already running on port 4322 as feature-branch evidence; it comes from
  `/Users/xuyin/Documents/Repository/qa-skills`.
- A baseline full `npm test` under heavy load once timed out two one-second crash-marker polls in
  `feedbackStore.test.mjs`; the file passed immediately in isolation. Final shipping still requires
  a clean complete `npm test` rather than accepting that baseline flake.
- The duplicate-active-start server test is intentionally synchronized with a deferred adapter.
  Do not simplify it back to an immediately resolving mock; that recreated a 202/409 race.
- Sync reservation cleanup is capability-bound. Do not replace it with pathname-only cleanup or
  make `list()` silently ignore arbitrary corrupt persisted directories.
- Historical promotion bytes, Sync history, feedback events, Activity events, and run journals are
  append-only evidence. Do not rewrite them to make reads pass.
- Resume/retry must keep the original run ID and frozen target set; new accepted starts must create
  distinct audit rows.
- The user-specific knowledge path may appear in README prose only; production code and fixtures
  must derive roots dynamically.
- Keep `.superpowers/`, `output/`, browser profiles, `.env`, and other runtime artifacts out of git.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/fc7b/qa-skills && npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --reporter=dot
```

# After the gate-blindness leftovers — what is closed, and what to start on

**Model: this file is a router plus four findings, not a work item. The work it routes to is
[`after-s11-part1.md`](after-s11-part1.md) §1 (Opus) and
[`leftovers-after-dashboard-enhancements.md`](leftovers-after-dashboard-enhancements.md) §1–§2
(Opus).**

---

Two PRs merged at VERSION `0.15.72.0`:

- [#499](https://github.com/xuyin_mstr/qa-skills/pull/499) — all four items of
  [`leftovers-after-gate-blindness.md`](leftovers-after-gate-blindness.md). That file is **fully
  closed**; do not re-open it.
- [#501](https://github.com/xuyin_mstr/qa-skills/pull/501) — the two qa-plan-orchestrator tests that
  had merged RED on `main`.

## Start here, in this order

1. [`after-s11-part1.md`](after-s11-part1.md) **§1** — Actions is disabled by enterprise policy, so
   nothing runs the ~15,000 tests. Unchanged, still the live problem, and §501 below is the first
   *measured* instance of its cost.
2. [`leftovers-after-dashboard-enhancements.md`](leftovers-after-dashboard-enhancements.md) **§1–§2**
   — qa-browser-test's declared inputs, and a committed `run_report.json` that disagrees with its own
   trace. Untouched by the last two passes and still the largest open correctness work.
3. `after-s11-part1.md` §3–§5 (trace ratchet, eval case, BACKTEST).

## Finding 1 — the CI-scope gap now has a real incident behind it, not just an argument

`after-s11-part1.md` §2 justifies a deliberately narrow CI scope (`lib/tests/`,
`lib/run-trace/tests/`, `tools/run-dashboard/tests/`, `test-support/tests/` — 100 files, 1670 tests,
~30 s) on flakiness grounds, and its rule is **"widen the CI scope only against a repeated
measurement, never against a directory name."** That rule stands. What it now has that it did not
have before is a cost:

**Two tests in `skills/qa-plan-orchestrator/` were red on `main` and nothing noticed.** They are
outside the scope, so even the (dormant) job would not have caught them. Neither was a product bug —
both were stale fixtures — but *diagnosing that* took the better part of a session, because one of
them looked exactly like a live regression.

**Both fixed tests are still outside the CI scope and can rot again the same way.** If you widen the
scope, `skills/qa-plan-orchestrator/` + `lib/tests/` measured **540 files / 5569 tests / 1 skipped**
green on an idle host in this session — one data point, and the rule needs a repeated one. Measure it
two or three more times on an idle host before adding it, and check `pgrep -f vitest` first.

## Finding 2 — a permanent test must not pin an INSTANCE in a store that has a lifecycle

`skillGovernance/featureKeyedBacklink.test.mjs` read one hardcoded `knowledge/domain/` path and died
`ENOENT`. Nothing was lost: commit `06ff25c3` **consolidated** the BCIN-8337 article into the
BCIN-8729 one — which declares both keys in `source_history` and carries the backlink forward — and
archived the original. Re-pinning to the archived path would have broken again anyway: `8fa156cc`
purged eleven `.archived-*` files wholesale, including an **earlier** BCIN-8337 archive.

The knowledge base consolidates, archives and purges as normal operation. A test over it must resolve
its subject the way the store records identity (`source_history`), not by filename.

**Do not generalise this one further.** "Every feature-keyed article backlinks to its capability
matrix" does **not** hold today — 2 of 3 live articles have no such backlink — so writing that
invariant would be inventing a rule the repo has never held to, and it would be red on arrival.

## Finding 3 — when a test asserts "X does not happen", find out WHICH mechanism did X

`runPhase2_5.test.mjs` "(a) matching digest -> spine reused, no re-dispatch" failed by re-dispatching,
which reads as the sibling digest gate regressing. **The gate was innocent.** Instrumented, it shows
`spineDigest === manifestDigest`, status `ok`, verdict `reuse`; a standalone driver of
`resolveOrDispatchSpine` reuses correctly.

The dispatch came from a different, newer mechanism: the fixture spine cited none of the sibling
evidence, so `finalizePhase` raised `SIBLING_EVIDENCE_NOT_CITED`, set
`phase2_5_sibling_feedback_pending`, and **re-entered `runPhase2_5`** — and that re-entry passes
`siblingFeedbackRedispatch: true`, which bypasses the digest gate by design. The tell was two
`runPhase2_5` frames in one stack (`:86` and `:94`), and a probe inside the gate printing **once**
while the manifest-state probe printed **twice**.

Had the "stale test" reading been taken at face value and the test deleted, live coverage of a
working gate would have gone with it. The technique that settled it in minutes: a standalone
`node --input-type=module` script that drives the production function directly with the test's own
fixture, outside vitest. It needs no test runner and does not contend for the shared cache.

**Re-break every repaired test.** A test edited into passing is worse than a deleted one. Each repair
here was verified to still go red on a real regression: disabling `'reuse'` in
`decideSpineSiblingRefresh` reddens (a); removing the backlink reddens the backlink case only;
dropping `BCIN-8337` from `source_history` reddens the provenance case and names the right cause.

## Landmines

- **`core.bare` was `true` on the shared repo config mid-session**, which breaks `git status` and
  `git rev-parse --show-toplevel` in the main checkout **and in all ~19 linked worktrees** — every
  concurrent session at once. Set back to `false`. If `git status` starts answering
  `fatal: this operation must be run in a work tree` in a worktree that worked five minutes ago,
  check `git config core.bare` before believing the worktree is corrupt; `git worktree list` keeps
  working the whole time and shows the main checkout as `(bare)`, which is the tell.
- **Other sessions run vitest concurrently in sibling worktrees sharing one symlinked
  `node_modules`.** `ps aux | grep "[v]itest" | wc -l` before every run and before believing any
  failure set — this session saw 29 foreign vitest processes at one point. The
  `--no-file-parallelism` flag plus a single target file is the cheap way to get a trustworthy
  signal without waiting.
- **`.claude/worktrees/fix-pre-existing-test-failures` holds uncommitted, unrelated changes**
  (`CHANGELOG.md`, `VERSION`, `drafts/inbox.md`, two skill `run.sh` files) from a session that was
  stopped. It was left alone deliberately. Decide whether to keep or discard it before it gets
  merged into something by accident.

## Ship

End with `/ship`. Merge only on explicit instruction.

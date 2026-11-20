# qa-wdio-fix-jobs unattended mode for approved automation-review fixes

## Status

Accepted — 2026-11-20 (owner decisions 2026-11-20, `docs/2026-11-18-automation-review/SPEC-actions.md` Q3–Q5;
built with SPEC-actions "F5").

## Context

`qa-wdio-fix-jobs` fixes failing Library WDIO Jenkins jobs. It is `disable-model-invocation: true` and
human-invoked: a person names the jobs, reads the diagnosis and approves the plan at step 3 (the plan halt).
That approval is bound to the plan by digests (`authorization_digest`, `human_plan_sha256`, `reuse_digest`).
Every assertion change and every change the safety scan flags needs its own approval on top of the plan.

`automation-review` finds SCRIPT failures every review day. The owner approves a case for a fix
(`run.sh approve --for fix`, an `Approval { for: 'fix' }`) and wants that approval to be enough for an
unattended session (session D, started by `scheduled.sh`, ADR 0054) to open a **draft** PR (Q5), after a local
headless green run and with a CI rerun triggered on the fix branch (Q3), on both profiles, at most 3 per fire (Q4).

A prompt alone cannot hold that limit: an agent that misreads the plan could implement an assertion change, and a
draft PR with such a change is what the owner ruled out. The limit has to be enforced in code.

## Decision

- **The human path does not change.** The skill stays `disable-model-invocation: true`; the flag is not flipped.
  Without `--mode`, every command (`extract`, `validate`, `hook`, `scan`, `pr-body`) behaves exactly as before.
- **An explicit mode, `--mode approved-draft`, on the deterministic scripts.** Session D's prompt calls them with
  exact commands; its tool allow-list names them with the mode flag. The mode exists only for a case with an
  automation-review `Approval { for: 'fix' }`; the owner's approval of the case stands in for the step-3 halt.
  The verbs:
  - `worktree --mode approved-draft`: a fresh web-dossier worktree per fix on `areview/<profile>/<tc>`, from the
    fetched `origin/<base>` (a leftover worktree of the same path and fix branch is removed first; any other
    folder or worktree there is refused, never removed);
  - `validate --mode approved-draft`: the plan gate below, then the usual source, path, reuse, hook and checker
    validation;
  - `candidate --mode approved-draft`: validate, commit the candidate in the fix worktree, run the safety scan,
    save it, and report whether the candidate may go on;
  - `local-run --mode approved-draft`: the local headless runs of the plan's TCs on the committed candidate;
  - `publish --mode approved-draft`: the approval check, the full gate again, then push, CI rerun, draft PR.
- **The authorization limit is code.** In this mode only locator and interaction-step changes are implemented:
  - the plan may hold no `assertion_changes` entry (those are approvals only a person gives), no `delete`, no
    config change; whatever the agent would have proposed goes to the plan's `proposals`
    (`[{ kind: assertion | flagged | other, flag?, summary }]`), never into the diff;
  - the candidate's diff may not touch an assertion line (`expect(…)`, `assert…(`, `.should`, `takeScreenshot…(`)
    in any changed test script; an assertion line in the diff makes the attempt `proposal-only`;
  - `validate` and `scan` are mandatory; **any** scan flag (`assertion_removed`, `assertion_loosened`,
    `wait_or_sleep_added`, `timeout_increased`, `retry_added`, `test_skipped`, `product_code_touched`) makes the
    attempt `proposal-only`: no push, no PR; the flags become proposals;
  - the local headless run of the TCs must pass (3 clean runs of the committed candidate, each WDIO exit 0 with
    `👉✅` for every TC); a red run is `failed` with the run logs as evidence: no push, no PR;
  - `publish` recomputes all of the above from the files and the worktree; it never trusts an earlier verdict.
- **The approval is checked where the point of no return is.** Before it pushes, `publish` asks automation-review
  (`run.sh fix-record --run <dir> --case <id> --check`, read-only) whether the case's `fix.state` is `approved`;
  anything else refuses. `fix-record` checks it again before it records.
- **Draft only, never more.** The branch is pushed only to `refs/heads/areview/<profile>/<tc>` of the worktree's
  own `origin` (github.com, repository `web-dossier`); the CI rerun is the failed job itself with
  `Branch = <fix branch>` (the job's other parameters as the extraction read them, `buildTriggerParams`) through
  `skills/jenkins/scripts/jenkins.mjs`; the PR is opened with `gh pr create --draft` and checked to be a draft
  afterwards. Session D never merges, never marks a PR ready for review, never pushes another ref, and does not
  wait for the CI result (the scorecard reads it later).

## Consequences

- An unattended fix can only ever be a draft PR with locator / interaction-step changes. Anything else ends as
  `proposal-only` (the plan and its proposals are in the run folder's fix result) or `failed`, and the owner
  decides by hand, on the human path.
- The prompt cannot widen the limit: a plan with an assertion change is refused by `validate`, a diff with one is
  refused by `candidate` and `publish`, and the allow-list holds no `git push` and no `gh pr create`.
- The assertion-line rule is conservative: a locator changed inside an `expect(...)` line also becomes a proposal.
  That errs toward no PR, which is the safe side.
- Session D cannot run on a machine without the web-dossier checkout, its `tests/wdio/node_modules` (cloned into
  the fix worktree) or `gh` logged in; those failures are recorded as `failed` and need the owner.

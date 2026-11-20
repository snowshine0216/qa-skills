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
- **The agent writes, the scheduler acts** (amended after the 2026-11-20 security audit and code review). Session D's
  agent has no shell: it reads the case and writes the plan, the reuse evidence, the PR prose and the change in the
  fix worktree (its Edit rules name that worktree's `tests/wdio/specs/` and `tests/wdio/pageObjects/` and its fix
  folder only; deny rules in code cover `.env`, hand secrets, `node_modules`, `.git`, package files, wdio config and
  scripts). `scheduled.sh` runs the deterministic verbs itself: `worktree` before the session; `validate`,
  `candidate`, `local-run`, `publish` and automation-review's `fix-record` after it.
- **An explicit mode, `--mode approved-draft --case <caseId>`, and nothing else.** Every path, branch, base, repo, CI
  label and job is derived in code from the caseId (`lib/qa-review/fixContextIo.mjs`): the data root only from
  `QA_SKILLS_MAIN_ROOT` / the primary checkout; the run folder must be the data root's folder of the run; the fix run
  folder `<run>/handoff/fix/<slug>`; the worktree `<dataRoot>/output/automation-review/fix-worktrees/<profile>/<job>-<tc>`
  on `areview/<profile>/<job>-<tc>` (a key per caseKey); the repo the realpath of the profile's test repo; the base
  `origin/<profile test branch>`; the CI label from the profile and the job from the case.
  `AUTOMATION_REVIEW_SESSION_CASE` (set by the scheduler) refuses every other case. The verbs:
  - `worktree`: a fresh worktree per fix (a leftover one of the same path and branch is removed; any other folder or
    worktree there is refused, never removed); `node_modules` copied and hashed; the facts in the script-written
    `work/worktree.json` (`sourceRevision`, `.git` pointer, hash);
  - `validate`: the plan gate below and its binding to the case (case, run, the recorded `sourceRevision`), then the
    usual source, path, reuse, hook and checker validation; an undeclared or out-of-scope change stops before any of
    the worktree's own scripts run;
  - `candidate`: validate, commit, scan against the base (merge base = the recorded `sourceRevision`), refuse a
    credential in the patch, save the scan and the script-written `work/candidate.json`;
  - `local-run`: the local headless runs of the plan's TCs on the committed candidate (below);
  - `publish`: the approval check, the full gate again, then the CI parameters, push, CI rerun, draft PR.
- **The authorization limit is code.** In this mode only locator and interaction-step changes are implemented:
  - the plan may hold no `assertion_changes` entry (those are approvals only a person gives), no `delete`, no
    config change, and no declared path other than the selected specs and page objects; whatever the agent would
    have proposed goes to the plan's `proposals` (`[{ kind: assertion | flagged | other, flag?, summary }]`);
  - the candidate's diff may not touch an assertion line (`expect(…)`, `assert…(`, `.should`, `takeScreenshot…(`)
    in any changed test script; an assertion line in the diff makes the attempt `proposal-only`;
  - **any** scan flag makes the attempt `proposal-only`: no push, no PR; the flags become proposals;
  - three clean local runs are required; a red run is `failed` with the run logs as evidence: no push, no PR;
  - `publish` recomputes all of the above from the files and the worktree; it never trusts an earlier verdict.
- **The approval is checked where the point of no return is.** Before it pushes, `publish` asks automation-review
  (`run.sh fix-record --run <dir> --case <id> --check`, read-only) whether the case's `fix.state` is `approved`;
  `fix-record` checks it again before it records.
- **Draft only, never more.** The CI parameters are read before the push (no `Branch` / `tcList` parameter: failed,
  nothing pushed). The branch is pushed only to `refs/heads/areview/<profile>/<job>-<tc>` of the worktree's own
  `origin` (github.com, repository `web-dossier`), with `--force-with-lease` on the sha the previous automation push
  left (none: the ref must not exist); the CI rerun is the failed job itself with `Branch = <fix branch>` and its
  stored parameters through `skills/jenkins/scripts/jenkins.mjs`; the PR is opened with `gh pr create --draft` in
  origin's own repository (a PR URL of another repository is failed) and checked to be a draft afterwards. Nothing
  merges, marks a PR ready for review, pushes another ref, or waits for the CI result (the scorecard reads it later).

## Consequences

- An unattended fix can only ever be a draft PR with locator / interaction-step changes. Anything else ends as
  `proposal-only` (the plan and its proposals are in the run folder's fix result) or `failed`, and the owner
  decides by hand, on the human path.
- The prompt does not carry the limit: a plan with an assertion change is refused by `validate`, a diff with one by
  `candidate` and `publish`, and the agent has no shell, so it cannot push, open a PR or run a verb with other
  arguments.
- **Residual risk (stated precisely).** `local-run` executes the agent-written specs and page objects with WDIO, as
  the user, on this machine. Mitigations in place: the run happens only after `validate` and `candidate` accepted the
  change (selected specs and page objects only, no scan flag, no assertion line, no credential in the patch), the
  runner's environment is scrubbed (PATH, a temporary HOME / TMPDIR, LANG, `HEADLESS=1`: no tokens, no SSH agent, no
  cloud keys, nothing of the qa-skills `.env`), `node_modules` must match the hash taken when it was copied, the
  worktree's `.git` pointer must be the recorded one, and the script-written `candidate.json` must name the HEAD.
  The code itself can still read the user's files and reach the network while it runs. Full isolation (an OS
  sandbox for the local run) is pending an owner decision and is not built.
- The assertion-line rule is conservative: a locator changed inside an `expect(...)` line also becomes a proposal.
  That errs toward no PR, which is the safe side.
- Session D cannot run on a machine without the web-dossier checkout, its `tests/wdio/node_modules` (copied into
  the fix worktree) or `gh` logged in; those failures are recorded as `failed` and need the owner.

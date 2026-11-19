# Record a PR opened outside the `pr` stage

Every feature automation PR this skill produces must be on file in its run folder. The `pr` stage
does that itself (`pr.json` and `task.pr_url`). When a PR is opened any other way (the run stopped
at local run, CI, a halt, or the PR was opened by hand from the run's worktree), record it:

```
bash skills/qa-wdio-author/scripts/run.sh record-pr <FEATURE> --run <run-id> --url <PR url> [--replace]
```

- `<FEATURE>` is the Jira key of the run (`output/qa-wdio-author/<FEATURE>/`).
- `--run` is the run folder id under `runs/`; use the run whose work the PR carries (usually the
  latest run of the feature).
- `--url` is the GitHub pull request URL (`https://github.com/OWNER/REPO/pull/N`).
- The verb writes `pr.json` (`url`, `repository`, `number`, `source: manual`, `recordedAt`) and sets
  `task.pr_url`. It never changes a stage status.
- Recording the same URL again is a no-op (`ALREADY_RECORDED`). A different URL is refused
  (`PR_ALREADY_RECORDED`, exit 2) unless `--replace` is given.
- A missing run folder or `task.json` is refused (`RUN_NOT_FOUND`, exit 3). Usage errors exit 1.
- Files land in the primary checkout's `output/` (`QA_SKILLS_MAIN_ROOT` override), never a managed
  clone.

Why: the harness scorecard counts feature automation PRs per feature. It takes a run's recorded PR
first; a PR the run did not record is only matched by its changed spec files or the feature key in
its title, body or branch, which can name the wrong feature (a PR body that names another key).

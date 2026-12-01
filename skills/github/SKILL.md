---
name: github
description: Interact with GitHub using the `gh` CLI. Use `gh issue`, `gh pr`, `gh run`, and `gh api` for issues, PRs, CI runs, and advanced queries.
version: 1.0.0
command: echo "doc-only skill — no executable entry point"
---

# GitHub Skill

Use the `gh` CLI to interact with GitHub. Always specify `--repo owner/repo` when not in a git directory, or use URLs directly.

## Pull Requests

Check CI status on a PR:
```bash
gh pr checks 55 --repo owner/repo
```

List recent workflow runs:
```bash
gh run list --repo owner/repo --limit 10
```

View a run and see which steps failed:
```bash
gh run view <run-id> --repo owner/repo
```

View logs for failed steps only:
```bash
gh run view <run-id> --repo owner/repo --log-failed
```

## API for Advanced Queries

The `gh api` command is useful for accessing data not available through other subcommands.

Get PR with specific fields:
```bash
gh api repos/owner/repo/pulls/55 --jq '.title, .state, .user.login'
```

## JSON Output

Most commands support `--json` for structured output.  You can use `--jq` to filter:

```bash
gh issue list --repo owner/repo --json number,title --jq '.[] | "\(.number): \(.title)"'
```

## Gotchas

- **GitHub Actions is disabled by enterprise policy** on the `*_mstr` Enterprise Managed User
  repos. `gh workflow list` still shows workflows `active`, and
  `gh api -X PUT repos/<owner>/<repo>/actions/permissions -F enabled=true` returns `204` while the
  value reads back `false`; only an Enterprise admin can change it. The honest probe is
  `gh api repos/<owner>/<repo>/actions/permissions` (`"enabled":false`). Runs in `gh run list`
  are Copilot dynamic agents (`dynamic/copilot-*`), not evidence that Actions works. In qa-skills
  the git pre-push hook (`.githooks/pre-push`) is the only automatic test trigger, so do not plan
  work around "add a workflow and watch it go green".
- **Internal product repos live under `mstr-kiai`** (`web-dossier`, `workstation-ds`,
  `dossier-mobile`, `productstrings`, `android-dossier`, `server`, ...). They are private, and
  `gh search repos <name>` does not find them; probe `gh api repos/mstr-kiai/<name>` directly
  before calling a repo unreachable.
- **A bare `PR-<n>` change id carries no repo.** Recover the repo from the row's component, never
  from the number alone: two repos can share a PR number.
- **`productstrings` has duplicate twin PRs** (the same string added twice, one merged, one
  abandoned). Before concluding "PR X is unmerged, so the string is missing", search the repo for
  a sibling PR adding the same string.

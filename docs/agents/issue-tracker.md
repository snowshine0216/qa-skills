# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..." --label needs-triage`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments --jq '{number, title, body, labels: [.labels[].name], comments: [.comments[].body]}'`. Do not pipe human `--comments` text through `jq`.
- **List issues**: `gh issue list --state open --json number,title,body,labels --jq '[.[] | {number, title, body, labels: [.labels[].name]}]'` with appropriate `--label` and `--state` filters. Fetch comment bodies with the read command above, not the list.
- **Comment on an issue**: `gh issue comment <number> --body "..."`. Check the exit code before any follow-on close or edit.
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`. Required labels already exist in this repo: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`.
- **Close**: `gh issue close <number> --comment "..."` only after a required comment has succeeded, or use `--comment` as the single write.

Infer the repo from `git remote -v` — `gh` does this automatically when run inside a clone. Pass `--repo <owner>/<repo>` when the cwd is not that clone.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number> --json number,title,body,labels,comments,author --jq '{number, title, body, labels: [.labels[].name], comments: [.comments[].body], author: .author.login}'` and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh pr list --state open --json number,title,body,labels,author,comments` then `gh api repos/<owner>/<repo>/pulls/<n> --jq .author_association` per PR (`authorAssociation` is not a `gh pr list --json` field). Keep `CONTRIBUTOR`, `FIRST_TIME_CONTRIBUTOR`, or `NONE` (drop `OWNER`/`MEMBER`/`COLLABORATOR`).
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either. Classify with `gh api repos/<owner>/<repo>/issues/<n>`: HTTP 404 means missing; a `pull_request` object means it is a PR; otherwise it is an issue. Do not use `gh pr view <n> --json number` as a discriminator — it can exit 0 and echo the argv even when the number is not a PR. Do not treat auth, timeout, or repo errors as "this number is an issue."

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Run `gh issue view <number> --json number,title,body,labels,comments --jq '{number, title, body, labels: [.labels[].name], comments: [.comments[].body]}'`.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue: `gh api --method POST repos/<owner>/<repo>/issues/<map>/sub_issues -F sub_issue_id=<child-db-id>`, where `<child-db-id>` is `gh api repos/<owner>/<repo>/issues/<n> --jq .id`. Where the API returns 403/501 (feature unavailable), add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev. Auth, 404, 422, and rate-limit failures are errors — do not use the task-list fallback.
- **Blocking**: GitHub's **native issue dependencies** — the canonical, UI-visible representation. Add an edge with `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). Read blockers with `gh api repos/<owner>/<repo>/issues/<n>/dependencies/blocked_by` and drop any whose `state` is `closed`. Where that API returns 403/501, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every remaining blocker is closed. Do not treat a failed POST as permission to start the child.
- **Frontier query**: paginate the map's children with `gh api --paginate repos/<owner>/<repo>/issues/<map>/sub_issues` (or the map body task list when sub-issues returned 403/501). Keep only `state: open` children. Drop any with an assignee or an open native blocker (a `dependencies/blocked_by` entry whose `state` is not `closed`, or an open issue in the `Blocked by` line). First in map order wins. Do not run unscoped `gh issue list --state open`. `gh issue list --json` cannot emit `issue_dependencies_summary`.
- **Claim**: `gh issue edit <n> --add-assignee @me` — the session's first write. Check the exit code. GitHub allows multiple assignees, so treat the ticket as claimed only when the session user is the sole assignee; if another assignee is already present, stop.
- **Resolve**: `gh issue comment <n>` with a heredoc body (must succeed), then `gh issue close <n>`, then append a context pointer (gist + link) to the map as a **new comment** on the map issue (`gh issue comment <map>`). Do not `gh issue edit --body` the whole map — that last-write-wins and can drop another session's Decisions-so-far. Check each exit code; do not close if the comment failed.

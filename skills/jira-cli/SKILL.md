---
name: jira-cli
description: CLI wrapper for Jira operations — create, view, edit, transition, search; handle "close ts" requests for Jira Test Sets; post HTML evidence comments with mentions, panels, tables, and screenshots.
version: 1.0.0
command: bash skills/jira-cli/scripts/jira-run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-jira-cli" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-jira-cli" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# Jira CLI

Use this skill for normal Jira CLI workflows, ADF **descriptions**, and HTML **evidence comments**.

## When to Use

- Create, view, edit, transition, or search Jira issues
- Run JQL with workspace-aware credentials
- Traverse StrategyAgile feature hierarchy and discover child-linked PRs
- Update an issue `description` with Atlassian Document Format
- Post to Jira / comment on the ticket / add a Jira comment with mentions, panels, tables, and screenshots

## When the user says "close ts"

For the Jira Test Sets the user identifies, "close ts" means **Result = Pass** and **Status = Done**.

1. Resolve the requested issue keys and read their issue type, Result, and Status in Jira. Apply this workflow only to the requested Test Set issues.
2. Set Result to **Pass** if needed. On StrategyAgile, Result is `customfield_10322` and the Pass option ID is `10317`. Confirm the field and option in the target context before using those IDs. With the Atlassian connector, pass `additional_fields: {"customfield_10322":{"id":"10317"}}` to `editJiraIssue`.
3. Once Result is Pass, transition the issue to **Done** if needed. Use the Jira transition whose destination is Done, or run `bash skills/jira-cli/scripts/transition-jira.sh ISSUE-123 Done`.
4. Read back both fields for every requested issue. Report which issues have both values and identify any issue that could not be fully updated or verified.

## When the user says "post to jira"

This is the default posting path for "post it to jira", "comment on the ticket", and "add a Jira comment". Done when the issue shows one HTML evidence comment — mentions, verdict panel, tables, embedded screenshots — not a plain-text `jira issue comment add`.

For **Done / validation / fix-confirmation** comments, also follow the BCIN-10451 shape in [references/rich-comment.md](references/rich-comment.md#done--validation-comment-bcin-10451-shape): labeled Environment / Original report / Fix reference / UI path / QA copy / Scope paragraphs plus a `Verification results` table.

1. **Preamble.** Run the preamble block above if it has not run this turn. Done when `/tmp/.qa-skills-tel-jira-cli` exists for this turn and any `UPGRADE_AVAILABLE` line has been handled.
2. **Cookbook.** Read [references/rich-comment.md](references/rich-comment.md) before composing the body. Done when the HTML primitives, two-phase media rule, and `contentFormat: html` post shape are in context.
3. **Mentions.** Resolve each person from the issue's existing comments or `bash skills/jira-cli/scripts/resolve-jira-user.sh`. Use only returned `accountId` values; never invent an id. Done when every mention span has a real id, or unresolved people are plain `[@Name]` text (not a mention span).
4. **Screenshots (phase 1 only).** For each local file, Atlassian `uploadAttachmentToJiraIssue` with `filePath` only. Run the returned upload command. Keep `fileId` + `collection`. Done when every screenshot has those two ids and phase 2 was not invoked.
5. **Build.** Write JSON (`to`, `cc`, `opening`, `verdict`, `contextParagraphs`, `tables`, `screenshots`) and run `bash skills/jira-cli/scripts/build-comment-payload.sh <input.json> [output.html]`. Done when the output is an HTML fragment (no `<html>`/`<body>`) with mention spans and any `data-width-type="percentage"` figures.
6. **Post.** Atlassian MCP `addOrEditJiraIssueComment` with `contentFormat: html` and `commentBody` set to that fragment. Omit `inlineFileId` when figures are already in the body. Done when the comment appears on the issue.
7. **Verify editing.** Read back the posted comment, then open that comment in Jira's actual Edit UI. Rendered output and API readback alone do not prove editability. Done when Edit loads the full formatted comment, including caption paragraphs and media, and the verification is cancelled without saving.
8. **HTML for evidence.** Descriptions may still use ADF via `build-adf.sh`. Evidence/results comments use the HTML path above. Done when this comment was not posted with `jira issue comment add` (plain text drops mentions, media, and panels).
9. **Redact.** Keep secrets, customer-cloud passwords, webhook URLs, tokens, and local filesystem paths out of the JSON. The builder rejects a denylist of home/temp paths and common `password=`/`token=`/`webhook.office.com`/`hooks.slack.com` substrings; it is not a full secret scanner. The agent still must not put secrets, customer-cloud passwords, or local paths in the JSON. Done when the posted fragment has none of them.

## Layout

- `scripts/`: user-facing entrypoints; domain helpers in `scripts/lib/` including `scripts/lib/comment/` for HTML evidence comments
- `references/rich-comment.md`: HTML evidence-comment cookbook (mentions, panels, tables, screenshot upload)
- `references/strategyagile.md`: StrategyAgile hierarchy and JQL search notes
- `tests/`: focused unit and integration checks for the skill helpers and entrypoints

## Prerequisites

1. Install `jira-cli` and run `jira init`
2. Add `JIRA_API_TOKEN` and `JIRA_BASE_URL` to a `.env` file. **The wrapper scripts (`jira-run.sh`, `search-jira.sh`, etc.) auto-load `.env`** — no manual `source` or `export` needed. Resolution order (first found wins):
   - `JIRA_ENV_FILE` env var (explicit path)
   - **Skill folder** (same dir as SKILL.md) — recommended; `cp .env.example .env` there
   - Repo root `.env`
3. Make sure `jq`, `curl`, and `node` are available for publish scripts
4. For live publish commands, use a sandbox issue and provide `JIRA_USER_EMAIL` if your local Jira config does not include `login`

## Script Entry Points

### Core wrappers

```bash
bash skills/jira-cli/scripts/jira-run.sh issue view ABC-1 --plain
bash skills/jira-cli/scripts/search-jira.sh --jql "status = 'In Progress'" --plain
```

### ADF descriptions vs HTML comments

```bash
bash skills/jira-cli/scripts/build-adf.sh input.md output.json
bash skills/jira-cli/scripts/resolve-jira-user.sh alice@example.com
bash skills/jira-cli/scripts/build-comment-payload.sh input.json [output.html]
```

### Attachments (scripts)

```bash
bash skills/jira-cli/scripts/attach-jira.sh ABC-1 shot-1.png shot-2.png
```

`attach-jira.sh` uploads local files to an issue in one REST call (`POST /rest/api/3/issue/<key>/attachments`,
`X-Atlassian-Token: no-check`) for scripts that cannot use the Atlassian MCP upload. It prints
`{"key":…,"attached":[file names]}`; the token goes to curl on stdin and is never printed. Tests:
`bash skills/jira-cli/tests/attach-jira.sh` (fake curl).

### REST comment with mentions (scripts)

```bash
bash skills/jira-cli/scripts/comment-jira.sh ABC-1 payload.json
```

`comment-jira.sh` posts one comment (`POST /rest/api/3/issue/<key>/comment`) from `{"body": <ADF doc>}` (build it with
`lib/jira/adf.mjs`). Use it when a script must mention someone: `issue comment add` is plain text. It prints
`{"key":…,"id":…}`; the token goes to curl on stdin and is never printed. Tests: `bash skills/jira-cli/tests/comment-jira.sh`
(fake curl).

### Transition by destination status (scripts)

```bash
bash skills/jira-cli/scripts/transition-jira.sh ABC-1 "Validation In Progress"
```

`transition-jira.sh` moves an issue to a **status** by the transition whose destination is that status (case-insensitive).
Use it from scripts instead of `issue move`, which matches transition *names*: StrategyAgile Features name their
transitions `1`..`6`, so `jira issue move BCIN-1 "Validation In Progress"` fails there. No match exits 1 and names the
reachable statuses. Prints `{"key":…,"status":…,"transition":<id>}`. Tests: `bash skills/jira-cli/tests/transition-jira.sh`
(fake curl).

### REST create (scripts)

```bash
bash skills/jira-cli/scripts/create-jira.sh payload.json
```

`create-jira.sh` creates an issue in one REST call (`POST /rest/api/3/issue`) from a payload file
`{"fields": {"project": {"key": …}, "issuetype": {"name": …}, "summary": …, "description": <ADF>, "customfield_N": …}}`.
Use it when `jira issue create --custom` cannot send a field: jira-cli 1.7 serializes only string, option
(`{"value"}`), number, project and array custom fields, so a version field (e.g. a Release, `{"name": "26.12"}`) is
rejected ("The Release value must be an object"). It prints the created issue JSON (`{"id","key","self"}`); on a
refusal, Jira's error body (`{"errorMessages":[],"errors":{…}}`) on stdout and exit 1. The token goes to curl on stdin
and is never printed. Tests: `bash skills/jira-cli/tests/create-jira.sh` (fake curl).

`build-adf.sh` is for **descriptions**. It writes the ADF doc to `output.json`, or to stdout when no output is given, and reads markdown from stdin for `-`. Evidence comments always use `build-comment-payload.sh` + `contentFormat: html`.

## Recommended Workflow

1. Use `jira-run.sh` or `search-jira.sh` for normal Jira CLI reads and edits.
2. For StrategyAgile feature breakdowns, follow
   [references/strategyagile.md](references/strategyagile.md): children use
   `parent = <feature>`, Jira Cloud searches use `/rest/api/3/search/jql`, and
   counts use `approximate-count`.
3. Convert markdown to ADF with `scripts/build-adf.sh` when the **description** is richer than plain text.
4. Resolve mention candidates with `scripts/resolve-jira-user.sh`; it prefers exact matches, supports safe direct accountId bypass, and returns explicit candidate lists when the result is ambiguous.
5. For evidence comments, follow **When the user says "post to jira"** (HTML fragment via `build-comment-payload.sh`).
6. **By default, `--update-description` merges new content with existing description** (safe, non-destructive).
7. Use `--overwrite` flag only when you need to replace the description entirely (destructive).
8. Add `--post` only when writing to a sandbox issue is intended.

## Common Jira CLI Commands

Use `jira-run.sh` (not raw `jira`) so credentials are loaded from `.env`:

```bash
# <skill-path> = skills/jira-cli
bash <skill-path>/scripts/jira-run.sh issue list --plain --columns key,summary,status --no-headers
bash <skill-path>/scripts/jira-run.sh issue view ISSUE-123 --plain
bash <skill-path>/scripts/jira-run.sh issue edit ISSUE-123 -s "Updated summary"
bash <skill-path>/scripts/jira-run.sh issue move ISSUE-123 "In Progress"
bash <skill-path>/scripts/jira-run.sh issue comment add ISSUE-123 "Plain-text comment"
bash <skill-path>/scripts/jira-run.sh sprint list --current
```

`issue comment add` is plain text only. Evidence comments use the HTML path above.

## Notes

- Prefer explicit Jira `accountId` values for mentions; do not guess from free-form names.
- When user resolution is ambiguous, keep the candidate list explicit and let the caller choose instead of silently tagging the first result.
- For automation that updates description and adds a comment, treat the comment as a follow-up step after description publish succeeds.

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "jira-cli" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

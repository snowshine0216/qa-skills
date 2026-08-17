---
name: customer-defect-analysis
disable-model-invocation: true
description: Hands-on investigation of one customer Jira defect — ticket-env repro, in-house check, RCA, screenshot comment.
version: 0.1.0
command: bash skills/customer-defect-analysis/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-customer-defect-analysis" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-customer-defect-analysis" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# Customer Defect Analysis

Hands-on investigation of **one** customer Jira defect: read the ticket, reproduce on the provided env, try the same steps in-house, write RCA, then attach screenshots and a wiki comment.

```bash
bash skills/customer-defect-analysis/scripts/run.sh --help
bash skills/customer-defect-analysis/scripts/run.sh init <ISSUE_KEY>
```

Output root: `output/customer-defect-analysis/<ISSUE_KEY>/{customer-env,inhouse,analysis,jira-upload}`.
Do not write under `output/customer-defect-triage`. This skill does not drive a browser itself.

## When to use / When not to use

| Use | Do not use |
|---|---|
| Human asks to read a customer ticket, reproduce on the provided env, try in-house, and analyze root cause. | `customer-defect-triage` — board ingest / human Assign on `:4319`. |
| One ticket, ticket-env + in-house loop, screenshot comment. | `defects-analysis` — risk report for a ticket, feature, or release. |
| | `rca` / `explain-defect` — doc-only fetch + write; no browser loop. |

## Workflow

### 1. Read the ticket

Use `bash skills/jira-cli/scripts/jira-run.sh` for `issue view`, comments, and `--raw` attachment JSON. Search siblings / `text ~` with `jira-run.sh issue list -p <PROJ> -q '...'`. Do **not** put `ORDER BY` inside `search-jira.sh` — it wraps JQL in `AND (...)` and Jira 400s.

**Done when:** you have summary, description, comments, attachment names, and any sibling hits on disk or in notes. Details: [references/read-jira.md](references/read-jira.md).

### 2. Parse env + steps

Extract host, project, login, and repro steps from the ticket only. Do not invent credentials. Stop if a required secret is missing.

**Done when:** env URL, project, and steps are written down, and every credential came from the ticket or the user.

### 3. Reproduce on the provided env

Use strategy-test + playwright-cli. Session name ≤ 17 chars on macOS. Screenshots go to `output/customer-defect-analysis/<KEY>/customer-env/`.

**Done when:** you have a pass/fail plus screenshots for the customer env. Details: [references/reproduce.md](references/reproduce.md).

### 4. Reproduce in-house

Use a healthy project. Resolve URLs from `QA_BI_*` or `skills/strategy-test/env.json` — never hardcode a lab host. Record did-not-repro as a valid result. Screenshots go to `.../<KEY>/inhouse/`.

**Done when:** in-house result is recorded (repro or did-not-repro) with evidence.

### 5. Classify

Read sibling tickets, feature tickets named in comments, MD/upgrade logs, and reports-work / dossier-fails splits. Classify **upgrade-regression** vs **product regression** vs **env-only**. Name the best owner from ticket history, not the current triage assignee. Example of an upgrade/MD miss: a Prompts-folder `UseInheritedLongName` flag that metadata update did not carry forward.

**Done when:** class + owner + evidence pointers are chosen. Details: [references/classify.md](references/classify.md).

### 6. Write RCA

Write `output/customer-defect-analysis/<KEY>/analysis/root-cause.md`.

**Done when:** that file exists and states repro results, class, owner, and why.

### 7. Publish (unless the user forbids posting)

```bash
bash skills/customer-defect-analysis/scripts/run.sh publish \
  --issue <KEY> --findings output/customer-defect-analysis/<KEY>/analysis/root-cause.md \
  --file <shot.png> [--file <shot2.png>]
```

Attach first, then API v2 wiki comment so `!file|thumbnail!` renders. `--dry-run` first if unsure. Never print `JIRA_API_TOKEN`.

**Done when:** the ticket has the attachments and wiki comment, or the user forbade posting. Details: [references/publish.md](references/publish.md).

## Topic map (read lazily)

- [references/read-jira.md](references/read-jira.md) — jira-run wrappers, `--raw` parse, sibling search, `search-jira.sh` ORDER BY trap
- [references/reproduce.md](references/reproduce.md) — session name, BI Web login, license Continue, lab limits
- [references/classify.md](references/classify.md) — upgrade vs product vs env-only; owner routing
- [references/publish.md](references/publish.md) — attach then API v2 wiki; dry-run; no tokens in stdout

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "customer-defect-analysis" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

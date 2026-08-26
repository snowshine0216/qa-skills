---
name: customer-defect-analysis
disable-model-invocation: true
description: Gated investigation of one customer Jira defect — repro, inspect, draft, approve-to-post.
version: 0.2.0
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

Gated investigation of **one** customer Jira defect: reproduce, inspect, draft a Jira comment, then post only after the human approves.

```bash
bash skills/customer-defect-analysis/scripts/run.sh --help
bash skills/customer-defect-analysis/scripts/run.sh init <ISSUE_KEY>
```

Output root: `output/customer-defect-analysis/<ISSUE_KEY>/{customer-env,inhouse,analysis,analysis/network,jira-upload}`.
Do not write under `output/customer-defect-triage`. This skill does not drive a browser itself.

## When to use / When not to use

| Use | Do not use |
|---|---|
| Human asks to read a customer ticket, reproduce on the provided env, try in-house, and analyze root cause. | `customer-defect-triage` — board ingest / human Assign on `:4319`. |
| One ticket, ticket-env + in-house loop, gated draft then approve-to-post. | `defects-analysis` — risk report for a ticket, feature, or release. |
| | `rca` / `explain-defect` — doc-only fetch + write; no browser loop. |

## Workflow

### Prelude — init, ticket, env

Not a human gate.

1. `bash skills/customer-defect-analysis/scripts/run.sh init <KEY>` — creates the workspace including `analysis/network`.
2. Read the ticket. Details: [references/read-jira.md](references/read-jira.md).
3. Parse env + credentials from the ticket. Stop if a required secret is missing.

**Done when:** the workspace exists, ticket notes are on disk, and every credential came from the ticket or the user.

### 1. Reproduce

Use strategy-test + playwright-cli on the ticket env. Session name ≤ 17 chars. Screenshots go to `.../<KEY>/customer-env/`. When a healthy in-house env exists, run the same steps there (`.../<KEY>/inhouse/`). In-house does not block the confirm stop.

Write `analysis/repro.md`: reproduced / not / blocked, steps, screenshot paths.

Details: [references/reproduce.md](references/reproduce.md).

**Done when:** `analysis/repro.md` exists and the screenshots it names are on disk.

**Stop:** ask the human to confirm the repro with `reproduced` / `yes`. Do not treat `approve` as publish until stage 4 after the draft was shown.

### 2. Inspect

Only after a confirmed repro. Follow [references/inspect.md](references/inspect.md): hook network before the failing click, dump JSON under `analysis/network`, then search local product clones. Classify ([references/classify.md](references/classify.md)) and write `analysis/root-cause.md`.

Skip this stage when the human confirmed did-not-repro.

**Done when:** `analysis/root-cause.md` states class, owner from history, request delta, and code pointers (or an explicit gap). For `upgrade-regression` and `product regression` only, also include the introducing PR or an explicit gap (searches named, no invented URL).

### 3. Draft

Follow [references/jira-comment.md](references/jira-comment.md). Write `analysis/jira-comment.md` as **markdown** (headings, bold, code). Regression drafts (`upgrade-regression`, `product regression`) start with How to reproduce in-house, Workaround, then Which PR introduced it, and why. Env-only omits the PR heading. Did-not-repro leads with **What we tried in-house**. Do not put `!file|thumbnail!` lines in the draft — live and dry-run `publish --file` appends thumbnails.

Dry-run:

```bash
bash skills/customer-defect-analysis/scripts/run.sh publish \
  --issue <KEY> --findings output/customer-defect-analysis/<KEY>/analysis/jira-comment.md \
  --file <shot> [--file ...] --dry-run
```

**Done when:** `analysis/jira-comment.md` follows [jira-comment.md](references/jira-comment.md) and dry-run printed the wiki body.

**Stop:** show the human the draft path; wait for `post it` / `approve` — do not publish until they approve.

### 4. Post

Only after explicit approve (`post it` / `approve`). Live `publish` without `--dry-run`. Same attach-then-v2 comment. Never print `JIRA_API_TOKEN`.

**Done when:** the ticket has attachments + comment, or the human declined (leave the draft on disk).

Details: [references/publish.md](references/publish.md).

### Close session

When the skill ends — publish succeeded, the human declined, or the operator stops without inspect — close the named session. Do NOT close at the stage-1 confirm gate (`reproduced` / `yes`): inspect needs the same session.

```bash
SESSION="${SESSION:-cda-${KEY}}"
playwright-cli -s="$SESSION" close
playwright-cli list   # confirm the name is not status: open
```

Do not `close-all` while other sessions may be live.

## Topic map (read lazily)

- [references/read-jira.md](references/read-jira.md) — jira-run wrappers, `--raw` parse, sibling search, `search-jira.sh` ORDER BY trap
- [references/reproduce.md](references/reproduce.md) — session name, BI Web login, license Continue, lab limits
- [references/inspect.md](references/inspect.md) — playwright-cli network hook, payload compare, local clones
- [references/classify.md](references/classify.md) — upgrade vs product vs env-only; owner routing
- [references/jira-comment.md](references/jira-comment.md) — reproduced vs did-not-repro comment skeleton; introducing PR
- [references/publish.md](references/publish.md) — attach then API v2 wiki; dry-run; approve-to-post; no tokens in stdout

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "customer-defect-analysis" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

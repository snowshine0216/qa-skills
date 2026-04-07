---
name: employee-review
description: |
  Write annual employee reviews in Workday. Gathers evidence from GitHub PRs and Jira
  tickets, drafts review comments per Workday form question, shows draft to you for
  approval, then fills the form field by field. Invoke when asked to "write employee
  reviews", "fill Workday reviews", or "annual review".
version: 1.0.0
command: echo "doc-only skill — no executable entry point"
---

# Employee Review

Annual performance review workflow. Gathers evidence from GitHub + Jira, drafts
comments per Workday question, gets your approval, then fills the form field by field.

**Hard gate:** Do NOT fill any Workday field before Step 5 approval.

---

## Step 0: Setup

### Find the `$B` binary

```bash
_ROOT=$(git rev-parse --show-toplevel 2>/dev/null)
B=""
[ -n "$_ROOT" ] && [ -x "$_ROOT/.claude/skills/gstack/browse/dist/browse" ] && B="$_ROOT/.claude/skills/gstack/browse/dist/browse"
[ -z "$B" ] && B=~/.claude/skills/gstack/browse/dist/browse
if [ -x "$B" ]; then
  echo "READY: $B"
else
  echo "NEEDS_SETUP"
fi
```

If `NEEDS_SETUP`: tell the user "Run `/setup-browser-cookies` first to build the browse
binary, then re-invoke `/employee-review`." Stop.

### Check Workday cookies

```bash
$B status 2>/dev/null | grep -q "Mode: cdp" && echo "CDP_MODE=true" || echo "CDP_MODE=false"
```

If `CDP_MODE=false`, check for imported cookies:

```bash
$B cookies 2>/dev/null | grep -c "myworkday.com" || echo "0"
```

If count is 0: tell the user "No Workday cookies found. Run `/setup-browser-cookies`
and import `wd5.myworkday.com`, then re-invoke `/employee-review`." Stop.

### Create output directory

```bash
REVIEW_DATE=$(date +%Y-%m-%d)
REPO_ROOT=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
RUN_DIR="${REPO_ROOT}/output/employee-review/${REVIEW_DATE}"
mkdir -p "${RUN_DIR}/evidence" "${RUN_DIR}/drafts"
echo "RUN_DIR: ${RUN_DIR}"
```

---

## Step 1: Navigate to Workday and Discover Form

### CRITICAL: URL contains literal `$` characters — always use single quotes

```bash
# Single quotes prevent bash from expanding $63721 and $40106 as variables
WD_URL='https://wd5.myworkday.com/microstrategy/d/inst/1006$63721/rel-task/2998$40106.htmld'
$B goto "$WD_URL"
```

Screenshot to verify you landed on the review page (not a login redirect):

```bash
$B screenshot "${RUN_DIR}/workday-landing.png"
```

Read the screenshot with the Read tool. If it shows a Workday login page: cookies
expired. Use AskUserQuestion: "Workday redirected to login. Please run
`/setup-browser-cookies` to refresh `wd5.myworkday.com` cookies, then tell me when
you're done." Wait for confirmation, then re-run the goto.

### Discover form structure

Take a full accessibility snapshot to see what the page contains:

```bash
$B snapshot
```

Then take an annotated screenshot with interactive element refs:

```bash
$B snapshot -i -a -o "${RUN_DIR}/workday-form-annotated.png"
```

Read the annotated screenshot with the Read tool. You are looking for:
- A list of employees / direct reports (names, dropdown, or tabs)
- Review sections (e.g., Goals, Core Competencies, Overall Rating)
- Text areas and comment fields under each section
- Rating dropdowns

If the form structure is blank or unrecognizable, use AskUserQuestion: "The Workday page
looks unexpected. Can you describe what you see? (e.g., a list of employees, a single
employee's form, a loading spinner?)"

Save your understanding of the form as `${RUN_DIR}/form-structure.json`:

```json
{
  "discovered_at": "<ISO timestamp>",
  "employees": ["<name1>", "<name2>"],
  "sections": [
    {
      "name": "<section name>",
      "questions": ["<question text>"],
      "has_rating": true,
      "has_comment": true
    }
  ],
  "navigation": "<one tab per employee | list | single form | unknown>",
  "notes": "<anything unusual>"
}
```

---

## Step 2: Gather Evidence

For each employee in the form, gather GitHub and Jira data.

If you don't know an employee's GitHub username or Jira display name, use
AskUserQuestion to ask **before** running the commands.

### GitHub (repo: xuyin_mstr/qa-skills)

```bash
GH=/opt/homebrew/bin/gh
USERNAME="<github-username>"
EDIR="${RUN_DIR}/evidence/${USERNAME}"
mkdir -p "${EDIR}"

# All PRs (merged + open + closed)
"$GH" pr list --repo xuyin_mstr/qa-skills --author "${USERNAME}" --state all \
  --json number,title,state,mergedAt,url \
  > "${EDIR}/prs.json" 2>/dev/null || echo "[]" > "${EDIR}/prs.json"

# Issues assigned
"$GH" issue list --repo xuyin_mstr/qa-skills --assignee "${USERNAME}" --state all \
  --json number,title,state,closedAt,url \
  > "${EDIR}/issues.json" 2>/dev/null || echo "[]" > "${EDIR}/issues.json"
```

### Jira (reuse existing skill scripts)

For **self-evaluations** (employee reviewing their own work), use `currentUser()`:

```bash
JIRA_RUN="${REPO_ROOT}/skills/jira-cli/scripts/jira-run.sh"

bash "${JIRA_RUN}" issue list \
  -q "assignee = currentUser()" \
  --plain > "${EDIR}/jira-assigned.txt" 2>/dev/null || echo "no results" > "${EDIR}/jira-assigned.txt"

bash "${JIRA_RUN}" issue list \
  -q "reporter = currentUser()" \
  --plain > "${EDIR}/jira-reported.txt" 2>/dev/null || echo "no results" > "${EDIR}/jira-reported.txt"
```

For **manager reviews** (reviewing a direct report), use the display name or email.
Do NOT use `search-jira.sh` with ORDER BY — it wraps JQL with project filters that
break the ORDER BY clause, causing a 400 error:

```bash
JIRA_RUN="${REPO_ROOT}/skills/jira-cli/scripts/jira-run.sh"
JIRA_NAME="<display-name-or-email>"

bash "${JIRA_RUN}" issue list \
  -q "assignee = '${JIRA_NAME}'" \
  --plain > "${EDIR}/jira-assigned.txt" 2>/dev/null || echo "no results" > "${EDIR}/jira-assigned.txt"

bash "${JIRA_RUN}" issue list \
  -q "reporter = '${JIRA_NAME}'" \
  --plain > "${EDIR}/jira-reported.txt" 2>/dev/null || echo "no results" > "${EDIR}/jira-reported.txt"
```

### Summarize evidence

Read the prs.json, issues.json, jira-assigned.txt, jira-reported.txt files and write
a plain-text summary to `${EDIR}/summary.md`:

```markdown
# Evidence: <Employee Name>

## GitHub Activity (xuyin_mstr/qa-skills)
- PRs merged: N
- PRs open: N
- Issues assigned/resolved: N

### Notable PRs
- #<num>: <title> (merged <date>)
- ...

## Jira Activity
- Tickets assigned: N
- Tickets resolved: N

### Notable themes
- <pattern from ticket titles>
```

---

## Step 3: Draft Review Comments

For each employee × each section/question in `form-structure.json`, write a draft
comment grounded in the evidence from Step 2.

**Drafting guidelines:**
- Name actual PRs or Jira tickets where relevant ("Completed the ci-batch-report
  Phase 5 work in PR #55, adding markdown validation and fixing table rendering")
- Strengths first, growth areas framed as opportunities
- **Write each comment as 3–5 bullet points** — one concrete achievement or observation
  per bullet. This maps directly to the bullet format used when filling Workday.
- Do not fabricate work. If evidence is thin, write what you have and flag it with
  `<!-- LOW EVIDENCE: review before approving -->`
- Match tone to the section (Goals = concrete outcomes, Overall = holistic summary)

Write to `${RUN_DIR}/drafts/<employee-name>-review-draft.md`:

```markdown
# Review Draft: <Employee Name>
Generated: <date>
Evidence: <N> PRs, <M> Jira tickets

---

## <Section Name>

### <Question Text>
- <First bullet: concrete achievement with PR or ticket reference>
- <Second bullet: another outcome or behavior>
- <Third bullet: cross-team or process impact>
- <Fourth bullet (optional): growth area framed as opportunity>

### Rating (if applicable)
Suggested: Meets/Exceeds/Below Expectations
Reason: <1 sentence>

---

## <Next Section>
...
```

---

## Step 4: Approval Gate

After drafting all employees, present a summary via AskUserQuestion:

> Drafts ready for N employees. Saved to:
> `output/employee-review/<date>/drafts/`
>
> **Alice Chen** — 12 PRs, 8 Jira tickets → `drafts/alice-chen-review-draft.md`
> **Bob Kim** — 3 PRs, 15 Jira tickets → `drafts/bob-kim-review-draft.md`
>
> Please open the draft files in your editor. Then tell me:
> - Which employees are approved to fill as-is?
> - Which need edits? (edit the draft files directly, then say "done editing")
> - Which should be skipped?

Wait for explicit response. If the user says "done editing", re-read the draft files
with the Read tool before filling.

**Do NOT proceed to Step 5 without named approval for at least one employee.**

---

## Step 5: Fill the Workday Form

For each approved employee:

### Navigate to their section

If the form uses tabs or a list per employee:

```bash
$B snapshot -i
# Find the ref for the employee's name or tab, e.g. @e7
$B click @e7
$B wait --networkidle
$B snapshot -i
```

Screenshot to confirm you are on the right employee:

```bash
$B screenshot "${RUN_DIR}/filling-<employee>.png"
```

Read the screenshot to verify before filling.

### Fill each comment field (with bullet formatting)

Each Workday comment field has a rich-text toolbar above it. Always activate bullet
formatting before filling, so the content renders as a bulleted list.

**Sequence for each comment field:**

```bash
$B snapshot -i
# 1. Click the comment textbox to focus it
$B click @e<comment-ref>
sleep 1

# 2. Find the Bullets button in this field's toolbar (it appears just above the
#    comment box — look for [button] "Bullets" in the snapshot near the comment ref).
#    Example: if comment is @e51, Bullets is typically @e<nearby> labeled "Bullets"
$B click @e<bullets-ref>
sleep 0.5

# 3. Fill with newline-separated lines — each line becomes one bullet
$B fill @e<comment-ref> "First bullet text
Second bullet text
Third bullet text"
sleep 1

# 4. Verify with diff snapshot
$B snapshot -D
```

**Finding the Bullets button:** Run `$B snapshot -i` and look for `[button] "Bullets"`
in the group directly above the comment `[textbox]`. Each goal section has its own
toolbar; match by proximity in the snapshot tree.

For rating dropdowns (Workday uses custom div comboboxes, NOT standard `<select>`):

```bash
# 1. Click the combobox to open the listbox
$B click @e<rating-ref>
sleep 1

# 2. Find the listbox options in the snapshot
$B snapshot -i   # look for [listbox] "Rating" with [option] entries

# 3. Click the target option directly
$B click @e<option-ref>
sleep 0.5
```

Do NOT use `$B select` — Workday dropdowns are div-based and will fail with
"Element is not a <select> element".

If a fill produces no change, retry:

```bash
$B click @e<comment-ref>
sleep 1
$B fill @e<comment-ref> "<text>"
```

If it still fails after 3 attempts, use AskUserQuestion: "I couldn't fill the
'<question>' field for <employee>. Can you fill it manually and tell me when done?"
Record `status: "manual"` in run.json for this field.

### Save draft (not submit)

Workday auto-saves every 30 seconds when a field is active — a banner confirms
"Autosave is enabled for this task". The Save button in the action bar may stay
disabled between interactions; that is expected. To trigger a manual save:

```bash
$B snapshot -i
# Find the Save button ref (e.g. @e185). If it is [disabled], click More first
# to re-enable it, then click Save.
$B click @e<more-ref>    # opens More menu — this re-enables Save
sleep 0.5
$B snapshot -i           # get fresh refs
$B click @e<save-ref>    # click Save (should now be enabled)
$B wait --networkidle
$B screenshot "${RUN_DIR}/saved-<employee>.png"
```

**IMPORTANT:** Do NOT click "Close" from the More menu — it navigates away from
the form and discards unsaved changes. Only click Save.

If Save remains disabled after three attempts, rely on autosave: wait 35 seconds,
then take a screenshot to confirm the banner shows "Autosaved".

---

## Step 6: Write Completion Record

After all employees are processed, write `${RUN_DIR}/run.json`:

```json
{
  "date": "<YYYY-MM-DD>",
  "completed_at": "<ISO timestamp>",
  "workday_url": "https://wd5.myworkday.com/microstrategy/d/inst/1006$63721/rel-task/2998$40106.htmld",
  "github_repo": "xuyin_mstr/qa-skills",
  "employees": {
    "<name>": {
      "status": "filled | skipped | manual",
      "prs": 0,
      "jira_tickets": 0,
      "draft_file": "drafts/<name>-review-draft.md",
      "notes": ""
    }
  }
}
```

Tell the user: "Done. Output saved to `output/employee-review/<date>/`."

---

## Output Structure

```
output/employee-review/<YYYY-MM-DD>/
├── workday-landing.png           # initial page screenshot
├── workday-form-annotated.png    # annotated form with @refs
├── form-structure.json           # discovered employees + sections
├── evidence/
│   └── <employee>/
│       ├── prs.json
│       ├── issues.json
│       ├── jira-assigned.txt
│       ├── jira-reported.txt
│       └── summary.md
├── drafts/
│   └── <employee>-review-draft.md
├── filling-<employee>.png        # screenshot before filling
├── saved-<employee>.png          # screenshot after save
└── run.json
```

---

## Error Reference

| Situation | Action |
|---|---|
| `$B` binary missing | Tell user to run `/setup-browser-cookies` first |
| Workday redirects to login | Ask user to refresh cookies, wait, retry goto |
| Unknown GitHub username | AskUserQuestion before evidence gathering |
| Unknown Jira display name | AskUserQuestion before Jira search |
| Fill fails 3 times | Hand off that field to user, record as "manual" |
| Save button not found | AskUserQuestion — never guess |
| Form looks unexpected | Ask user to describe what they see |
| Jira returns nothing | Note in draft, draft from GitHub only |
| Session expires mid-fill | Re-import cookies, resume from last unsaved employee |

---

## Notes

- The Workday URL contains literal `$` characters (`$63721`, `$40106`). Always
  assign with single quotes to prevent bash variable expansion.
- Evidence covers `xuyin_mstr/qa-skills` only. For other repos, gather data manually
  and paste into the draft files before approving.
- This skill saves drafts only — it never finalizes or submits the review cycle.
  Final submission is a separate HR action.
- Re-running on the same date overwrites the run directory. To preserve a prior run,
  rename it before re-invoking.

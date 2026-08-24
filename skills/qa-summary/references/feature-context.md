# Feature Context Collection — Schema & Rules

## Overview

Phase 1 spawns a Feature Context subagent to collect two artifacts that the main
phase-1 run cannot retrieve synchronously: the SE design Confluence page and the
feature implementation PRs (which often live on sub-tasks, not the parent issue).

---

## Output: `context/feature_design.json`

Written by the subagent; read by phase 1 `--post` and phase 3.

```json
{
  "pageId": "<Confluence page ID string, or null>",
  "pageUrl": "<Confluence page URL, or null>",
  "title": "<page title string, or null>",
  "backgroundText": "<prose for Section 2 Background subsection>",
  "problemText": "<prose for Section 2 Problem subsection>",
  "solutionText": "<prose for Section 2 Solution subsection>",
  "outOfScopeText": "<prose for Section 2 Out of Scope subsection>",
  "excerpt": "<first 200 chars of page body, or null>",
  "source": "confluence | jira_description | planner_design | fallback"
}
```

### Source hierarchy

| Source | When used |
| --- | --- |
| `confluence` | Confluence page fetched via SE Design field or description link |
| `jira_description` | Prose extracted from Jira issue description body |
| `planner_design` | Cached `confluence_design_<KEY>.md` from planner run |
| `fallback` | Nothing found — all text fields are empty strings |

### Rules

- Always write this file, even if all fields are empty (`"source": "fallback"`).
- Extract section text from the Confluence page structure. Use best-effort heading
  matching (`Background`, `Problem`, `Solution/Design`, `Out of Scope`).
- Plain text only — no Markdown formatting, no HTML tags.
- Limit each field to 2 000 characters.

---

## Output: `context/feature_prs.json`

Written by the subagent; read by phase 1 `--post` and phase 2 manifest builder.

```json
[
  {
    "url": "<full GitHub PR URL>",
    "repository": "<owner/repo>",
    "number": 42,
    "linkedIssueKey": "<Jira key of the sub-task or parent that linked this PR>",
    "sourceKind": "feature_change",
    "extractionSource": "subtask_remotelinks | subtask_comments | subtask_github_search | parent_remotelinks | parent_comments",
    "notes": "<optional string>"
  }
]
```

### Rules

- Always write this file, even if the array is empty (`[]`).
- Cap at 50 sub-tasks to bound API calls.
- For every child key, inspect Jira comments and remote links first with
  `jira issue view <CHILD> --raw` and `/rest/api/3/issue/<CHILD>/remotelink`.
- Then run `gh search prs "<ISSUE-KEY>"` for that child. Keep only titles matching
  `^ISSUE-KEY[;:]`; a body-only, number-only, or non-prefix match is not evidence.
- Resolve every candidate URL's state before writing the artifact, regardless of whether it
  came from Jira comments, Jira remote links, or `gh search prs`. Exclude every candidate
  whose resolved state is `CLOSED`; retain only `OPEN` and `MERGED` candidates. Use state only
  for filtering; do not write it to `feature_prs.json`.
- Deduplicate canonical PRs by `owner/repository#number` — the same PR must not appear twice.
- `sourceKind` is always `"feature_change"` for entries in this file.
- `number` must be the integer PR number parsed from the URL.

---

## Merge semantics (phase 1 `--post`)

`mergeFeatureDesignSeed` applies feature_design.json fields on top of the existing
`background_solution_seed.json`:

- Feature design fields **win** over empty seed fields.
- Existing non-empty seed fields are **preserved** when the feature design field is empty.
- All text is normalised to LF line endings.

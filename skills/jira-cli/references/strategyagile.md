# StrategyAgile hierarchy and GitHub discovery

Use these rules for StrategyAgile feature breakdowns. They supplement the
generic Jira CLI commands in the parent skill.

## Feature children use hierarchy

Stories and defects attach to a feature through Jira hierarchy:

```jql
parent = ABC-123
```

Filter by the site's actual issue type when needed:

```jql
parent = ABC-123 AND type = Defect
parent = ABC-123 AND type IN (Story, Task)
```

Do not substitute `linkedIssues()`. “Relates”, “Cloners”, and other issue
links are incidental and can be disjoint from the feature's children.

## Jira Cloud REST search and counts

`GET /rest/api/3/search` is removed. Use:

```text
GET /rest/api/3/search/jql
```

List every required field explicitly and paginate with `nextPageToken` until
`isLast` is true. The response does not provide a reliable `total` for this
workflow.

For a count without retrieving every issue, use:

```text
POST /rest/api/3/search/approximate-count
{"jql":"parent = ABC-123 AND type = Defect"}
```

Keep JQL URL encoding and JSON construction in `jq` or another structured
encoder; do not interpolate untrusted free-form text into a request.

## Feature-to-PR discovery

Use this chain:

1. Enumerate children with `parent = <feature>`.
2. For each Story or Task key, search GitHub:

   ```bash
   gh search prs "<ISSUE-KEY>"
   ```

3. Keep only PR titles whose first token matches the issue key:

   ```regex
   ^ISSUE-KEY[;:]
   ```

4. De-duplicate by repository plus PR number or canonical URL.

A bare feature-key search can match a PR number or unrelated body text, so it
is not sufficient evidence.

## Jira Integration comments

When the Jira/GitHub integration has linked a PR, its bot writes the PR URL to
ordinary issue comments. Read them with:

```text
GET /rest/api/3/issue/{key}/comment
```

This channel works with normal issue access. Do not depend on the development
status API, which may require “View Development Tools”, and do not expect
`/remotelink` to contain these bot links. Some issues have no integration
comment, so fall back to the strict child-key GitHub search above.

## Boundaries

- Resolve QA owners through the existing user-resolution helper; do not embed
  a personal account-ID list in this reusable skill.
- Keep external repository-specific reporting scripts outside `jira-cli`.
- Absence of a GitHub trailer is not evidence about authorship and is not part
  of feature-to-PR discovery.

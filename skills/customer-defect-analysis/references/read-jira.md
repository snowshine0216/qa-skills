**Purpose:** Read one customer ticket and its siblings through `jira-run.sh` without breaking JQL.
**Related:** [../SKILL.md](../SKILL.md), [./classify.md](./classify.md)

## Always wrap with jira-run.sh

Bare `jira` skips `.env`. Use the wrapper from repo root:

```bash
bash skills/jira-cli/scripts/jira-run.sh issue view BCFR-5960 --plain
bash skills/jira-cli/scripts/jira-run.sh issue view BCFR-5960 --comments 50 --plain
bash skills/jira-cli/scripts/jira-run.sh issue view BCFR-5960 --raw
```

`--raw` is JSON. Parse attachment filenames from it; do not guess names.

```bash
bash skills/jira-cli/scripts/jira-run.sh issue view BCFR-5960 --raw \
  | python3 -c 'import json,sys; i=json.load(sys.stdin)
print("\n".join(a["filename"] for a in i.get("fields",{}).get("attachment",[]) or []))'
```

If `--raw` wraps the issue, walk `fields.attachment` the same way. Record names; download only what you need.

## Sibling / text search

Prefer `jira-run.sh issue list` with an explicit project. `ORDER BY` is legal here:

```bash
bash skills/jira-cli/scripts/jira-run.sh issue list -p BCFR \
  -q 'text ~ "dossier fails" ORDER BY updated DESC' \
  --plain --columns key,summary,status --no-headers
```

`text ~` needs a phrase the customer or TSE already used. Also search keys named in comments (`BCIN-…`, feature stories).

## search-jira.sh ORDER BY trap

`search-jira.sh` wraps unscope JQL as `project in (…) AND (<your jql>)`. An `ORDER BY` inside that paren is a Jira 400:

```bash
# WRONG — AND (text ~ "x" ORDER BY updated DESC) → 400
bash skills/jira-cli/scripts/search-jira.sh --jql 'text ~ "x" ORDER BY updated DESC' --plain

# RIGHT — no ORDER BY inside search-jira.sh
bash skills/jira-cli/scripts/search-jira.sh --jql 'text ~ "x"' --plain

# RIGHT — ORDER BY on jira-run.sh issue list
bash skills/jira-cli/scripts/jira-run.sh issue list -p BCFR \
  -q 'text ~ "x" ORDER BY updated DESC' --plain
```

## Do not invent

- Do not invent credentials, hosts, or project names absent from the ticket or the user.
- Do not print `JIRA_API_TOKEN`.
- Do not treat the current triage assignee as the feature owner — that is classify work.

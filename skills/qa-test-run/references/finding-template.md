# Finding records

Every finding has a short **reader** file under `findings/` and, for issues, a full **audit** file under `audit/`. A person reproduces from the reader file alone; the audit file proves it. The coordinator writes both as soon as the problem is seen, listing gaps under the audit file's Limits, and `validate-run` checks the reader rules below.

## Reader issue: `findings/issues/I-NN.md`

The reader issue is the Jira description verbatim, so write it for a developer who has never seen the plan: plain sentences, exact UI labels in bold, real names and paths. Keep it within 40 non-blank lines. Object IDs belong in URLs only; lane IDs, aliases, and run jargon belong in the audit file. Give the login name and password the developer signs in with, read from `.env` when the coordinator writes the file: a developer can't read an env var name. Use lab test accounts only, never a customer or production credential. Run folders live under the gitignored `output/`, so the password stays out of git; it does travel into the Jira description.

```markdown
# I-01: [<Area>] <symptom a developer recognizes>

- Kind: <product (confirmed)|product (suspected)|product (intermittent)|tool|automation>
- Severity (proposed): <Blocker|Critical|High|Medium|Low>
- Seen: <N> of <M> (<which try was the fresh session>)
- Cases: <TC-NN, ...>
- Audit: [audit/I-01.md](../../audit/I-01.md)
- Jira: [<KEY>](https://strategyagile.atlassian.net/browse/<KEY>)

## Summary
<One to three sentences: what the user does, what goes wrong, and why it matters.>

## Environment
- URL: <Library URL>
- Build: <build>
- Browser: <name and version>
- User: `<login name>` / password `<password>` (<role and the rights that matter>)

## Steps to reproduce
1. Log in as `<login name>` (password `<password>`) and open <direct URL of BUG_<KEY>_I-01 or the existing object>
2. <one action per step, exact UI labels in bold>
3. <action>
   Issue here: <what visibly goes wrong>

## Actual
<exact message text or observed values>
![actual](../../evidence/<file>.png)

## Expected
<observable correct behavior>. Source: <acceptance criterion, design, or linked defect>.
```

Every product issue carries exactly one disposition bullet right after `- Audit:`. Keep the `- Jira:` line above when this run filed the issue, or when it recurs an existing ticket (name that ticket); a Defect candidates row for the issue names the same key in its Jira cell. Instead of the Jira line, an unfiled issue carries one `- Filing:` line:

- `- Filing: not filed: false alarm (<why>)` or `- Filing: not filed: by design (<source>)` when the run dropped it.
- `- Filing: owner decides (<what is missing>)` when only the owner can settle it.
- `- Filing: open (<next step>)` only while the run is running.

Tool and automation issues need neither. `validate-run` enforces this.

Optional sections: `## Control` names a passing neighboring case; `## Notes` holds one or two lines a developer needs, such as a workaround.

A `tool` or `automation` issue uses the same shape; its Steps reproduce the tool problem, and the `Issue here` marker is optional.

## Reader blocker: `findings/blockers/B-NN.md`

One file per cause, shared by every case it blocks.

```markdown
# B-01: <cause in plain words>

- Cases: <N>: <TC-NN at step S, ...>
- Unblock: <specific action and owner>
- Resume: <where each case restarts, or "rerun from step 1">
- Evidence: <relative screenshot or log path>
```

## Reader exclusion: `findings/excluded/X-NN.md`

```markdown
# X-01: <why these cases are not run by the bot>

- Cases: <TC-NN, ...>
- Reason: <plan label: manual, owner-only, or out of scope>
- Owner: <who runs or waives them>
```

## Audit issue: `audit/I-NN.md`

The audit file holds everything a reviewer needs to trust the reader file:

- **Origin:** lane, account, case, and plan step where it was first seen.
- **Objects:** full folder paths and IDs reopened and matched to the plan, and the rights checked.
- **Attempts:** one line per try with timestamp, outcome, session freshness, and evidence links. Report `Seen N of M`: N is reproductions and M is the actual number of attempts, at most three. List missing tries when fewer than three were attempted; planned tries are not performed tries.
- **Gate:** the four checks from the [execution rules](execution-rules.md) with yes/no and evidence: 3 of 3 including the fresh session; setup ruled out; expected result traced to its source; reader report complete. Add the control case when one exists.
- **Merged observations:** other lanes or cases that showed the same symptom.
- **Limits** and **Next action**.

## Audit case log: `audit/cases/TC-NN.md`

Each lane writes one per case: result, account, start and end time, then every planned step as `Action`, `Expected`, `Actual`, timestamp, and evidence path. Untouched steps are `Action: not attempted` and `Actual: not observed`. A passing case lists its unrun variants under `Gaps`.

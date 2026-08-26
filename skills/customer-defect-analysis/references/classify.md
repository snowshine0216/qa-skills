**Purpose:** Classify the defect and name the owner from history, not from the current triage assignee.
**Related:** [../SKILL.md](../SKILL.md), [./read-jira.md](./read-jira.md), [./reproduce.md](./reproduce.md), [./jira-comment.md](./jira-comment.md)

## Three classes

| Class | Meaning | Typical evidence |
|---|---|---|
| **upgrade-regression** | Worked on the prior build; broke after upgrade / metadata update / MD migration. | Version pin in the ticket; MD/upgrade logs; sibling tickets on the same upgrade; a flag or object the MD pass did not carry forward (example: Prompts-folder `UseInheritedLongName`). |
| **product regression** | Fails on a healthy in-house project on the same (or newer) build, with headroom. | In-house repro screenshots; feature ticket named in comments; recent code change. |
| **env-only** | Only the customer/lab env fails. In-house did-not-repro. | ODBC / I-Server memory / license / missing warehouse; customer-only config. |

Pick one class. If both upgrade and product apply, prefer the one the **first failing change** supports, and say so in `root-cause.md`.

## What to read before classifying

1. Sibling tickets (`jira-run.sh issue list -p <PROJ> -q '…'` — see [read-jira.md](./read-jira.md)).
2. Feature tickets named in comments (parent / `is implemented by` / pasted keys).
3. MD / upgrade logs attached to the ticket or linked from comments.
4. reports-work vs dossier-fails split: a reports-work failure is not automatically a dossier bug, and the reverse is also true.

## Owner routing

Name the **best owner from ticket history**, not the current customer-defect-triage assignee.

| Signal | Route to |
|---|---|
| Feature ticket / component owner / last engineer who shipped the area | **Feature owner** |
| Breakage isolated to an MD/upgrade pass, missing flag, or migrated object | **MD-update engineer** (or the engineer who ran that pass) |
| Current triage assignee only, no history tying them to the feature | Do **not** pick them. Say “triage assignee is X; owner unknown” and list the history you searched. |

```text
# In analysis/root-cause.md
Class: upgrade-regression
Owner: <name or account from history> (not triage assignee <name>)
Why: <one paragraph + ticket keys / log names>
```

If history is empty, write that. Do not invent an owner to close the step.

## Jira comment PR section

Regression classes (`upgrade-regression`, `product regression`) always include Jira comment section **Which PR introduced it, and why** ([jira-comment.md](./jira-comment.md)). When the hunt completes empty, name the searches and write **No introducing PR found**. When hunt tools failed (`gh`/Jira non-zero, auth, unread comments), write that the hunt failed — do not treat that as an empty search. Missing-capability that still fails in-house is product regression and always gets that heading. Env-only omits it.

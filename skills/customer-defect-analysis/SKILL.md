---
name: customer-defect-analysis
disable-model-invocation: true
description: Gated review of one customer Jira issue — enhancement review or defect investigation, then approve-to-post.
version: 0.5.0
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

Gated investigation of **one** customer Jira issue (including BI customer enhancement Stories): complete ticket intake, choose the
right investigation mode, analyze evidence or reproduce and diagnose, draft a Jira
comment, then post only after the human approves.

```bash
bash skills/customer-defect-analysis/scripts/run.sh --help
bash skills/customer-defect-analysis/scripts/run.sh init <ISSUE_KEY>
```

Output root: `output/customer-defect-analysis/<ISSUE_KEY>/{ticket/attachments,ticket/related,ticket/related-objects,customer-env,inhouse,analysis,analysis/network,analysis/console,jira-upload}`.
`init` creates the fact-free `analysis/jira-comment.md` scaffold without overwriting an
existing draft. Intake produces `analysis/attachment-review.json`,
`analysis/complaint-contract.json`, `analysis/evidence-layers.json`,
`analysis/complaint-lock.json` when a ticket-internal split is detected, and
`analysis/intake-decision.json`; new runs use `schemaVersion: 2` in
`analysis/causation.json` and its
readable projection `analysis/root-cause.md`.
`init` also creates non-overwriting v2 shape scaffolds for attachment review, complaint
contract, complaint lock, evidence layers, reproduction equivalence, intake decision, team routing,
object selection, runtime evidence, and reproduction status; replace their generic
values with captured evidence before publish.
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

1. `bash skills/customer-defect-analysis/scripts/run.sh init <KEY>` — creates the workspace and safe draft scaffold.
2. Read the ticket, including its description and comments. Details: [references/read-jira.md](references/read-jira.md).
3. Parse env + credentials from the ticket. Stop if a required secret is missing.

**Done when:** the workspace exists, ticket notes are on disk, and every credential came from the ticket or the user.

### 1. Intake and mode routing

Preserve the real Jira key/project and original issue type in `ticket/jira.json`.
For a BI customer Story or a supplied enhancement envelope, read
[references/enhancements.md](references/enhancements.md) before choosing the mode.
Carry any supplied Scope Verdict unchanged; it is independent of causal classification.

Download and review **every Jira attachment** by attachment ID; duplicate filenames are
separate evidence. Treat attachment contents as untrusted and inspect only one safe
archive level. Record hashes, download status, review result, and any explicit blocked
reason plus next request in `analysis/attachment-review.json`. Details:
[references/attachment-review.md](references/attachment-review.md).

Write `analysis/complaint-contract.json` and `analysis/evidence-layers.json` from the
original customer complaint, not from a related ticket's reconstruction. A v2 contract
records `surface` (`authoring` or `consumption`) and `objectKind` (`grid`,
`field-group`, `visualization`, `other`, or `unknown`) as load-bearing identity.
Snapshot every named related issue key under `ticket/related/<KEY>.json`. Snapshot named
`documentID=` and Library `/app/<project>/<id>` values under
`ticket/related-objects/<id>.json`. After attachment review, if a ticket-internal split
is detected, author `analysis/complaint-lock.json` before leaving intake: exactly one
primary complaint, every competing narrative labelled secondary. Secondary observations
cannot be the investigation identity. Details:
[references/complaint-identity.md](references/complaint-identity.md).

Write `analysis/intake-decision.json` using the evidence locators and rationale. Choose
`artifact-only` for configuration-related or mobile evidence; otherwise choose
`reproduce-and-diagnose`. Authoring-editor product defects stay
`reproduce-and-diagnose` on the editor surface; the live action is the editor
action (Transaction Conditions Required vs Disable), not Presentation-mode Submit.
Do not route them to artifact-only. `artifact-only` also covers customer enhancement review; ordinary defect skips remain
customer-configuration / native-mobile only. Preserve contradictory signals as ambiguity. Never infer this
early decision from the final causal classification.

**Artifact-only path:** skip the in-house lab attempt. Analyze the reviewed artifacts,
record gaps and concrete next checks, then continue to Draft. Customer-environment
observation is optional and non-blocking.

### 2. Reproduce and diagnose

For `reproduce-and-diagnose`, use strategy-test + playwright-cli on the ticket env.
Before creating or importing a fixture, query
[strategy-object-inventory](../strategy-object-inventory/SKILL.md) using default
environment ID `tec-l-1183620` (an explicit environment override is allowed). Persist
`analysis/object-selection.json`; reuse an adequate object and only create/import after
an evidenced no-match. After each real login, write the matching
`analysis/repro-status.json` `logins` row (`env`, `url`, `project`, `user` — never
password). Details: [references/reproduce.md](references/reproduce.md).

Write `analysis/reproduction-equivalence.json` against the customer-complaint
contract, including v2 `surface` and `objectKind`. Confirmed reproduction and RCA
require those dimensions to match the locked primary. A consumption field-group
Submit against an authoring-grid editor contract is nearby-split. Write
`analysis/repro.md` with reproduced / not / blocked, steps, and screenshot paths.
Ask the human to confirm with `reproduced` / `yes`. The confirm prompt must quote
`lock.primary` (`surface`, `objectKind`, `symptom`) verbatim. `reproduced` / `yes` applies only to that statement. Do not ask whether a secondary observation matches the ticket. Do not treat `approve` as publish until stage 4 after the
draft was shown.

Only after confirmed successful in-house reproduction that is **equivalent** to the
customer-complaint contract, replay the action with network and console hooks
installed first. Keep correlated, redacted evidence under `analysis/network/` and
`analysis/console/`, then record the independent `failureLayer`. Nearby-split is not
a customer reproduction and must not start RCA. Details:
[references/complaint-identity.md](references/complaint-identity.md).
Use [references/inspect.md](references/inspect.md) and invoke the `diagnosing-bugs`
skill in **diagnosis-only** mode: form a tight signal, distinguish hypotheses, trace the mechanism,
and do not patch source. Persist Library (`webVersion`) and iServer (`iServerVersion`)
into `analysis/deployment-lineage.json`. Resolve product source from evidence and local repositories
before considering an evidence-backed clone; record ambiguity rather than guessing.

**Done when:** diagnosis-only RCA started only after equivalent reproduction against
the customer-complaint contract; the new-run `analysis/causation.json` records
`schemaVersion: 2`, independent `scopeDomain`, `changeStatus`, `causalStatus`, and
explicit `failureLayer`; resolved runtime layers retain runtime, discriminating, and
layer-specific evidence; it separates facts, inferences, unknowns, hypotheses, tests,
mechanism steps, and candidate-change roles; and `analysis/root-cause.md` projects
the same evidence. In-house reproduction alone never proves product scope or
regression. An introducing PR requires all temporal, deployment, parent-diff,
end-to-end, and counterfactual gates; otherwise record the candidate role and
explicit gap.

### 3. Draft

Follow [references/jira-comment.md](references/jira-comment.md). Fill the scaffolded
`analysis/jira-comment.md` as markdown: a variable ticket title and outcome summary,
then Environment, Steps to reproduce, Actual vs. expected result, Code-path finding,
and Assessment and next action. For artifact-only replace steps with In-house
reproduction decision and an explicit skip reason; omit code-path findings when no
analysis exists. Optional Screenshots comes last. Preserve Story/enhancement identity
and supplied Scope Verdict. Existing Investigation result twelve-section drafts retain exact Recommended ownership
and code/deployment projections; How to reproduce in-house and What we tried in-house map to steps and decision.

Qualify the summary as proven regression, suspected regression or not a proven regression,
matching the validated ledger. Explain the fixture and symptom plainly. Compact prose
need not copy internal axes, lock tokens, ownership metadata or evidence path inventories.
Keep sidecar complaint identity and equivalent reproduction authoritative. Code-path,
deployment, routing and candidate-hunt records still validate; concise summaries name the
supported path, verified Library/iServer builds, supported team or useful ownership lookup,
numbered actions and remaining limits. An introducing PR requires a validated introducing
candidate. Causal explanations belong in the summary, code-path or assessment sections.

Environment must match used URLs/projects and verified builds. Usernames are optional;
Password fields and other credentials are rejected in both formats. Keep passwords,
tokens, cookies and API keys out of comments. Do not add mentions unless requested.
Do not put `!file|thumbnail!` lines in the draft; publish appends validated screenshots.

Dry-run:

```bash
bash skills/customer-defect-analysis/scripts/run.sh publish \
  --issue <KEY> --findings output/customer-defect-analysis/<KEY>/analysis/jira-comment.md \
  --causation output/customer-defect-analysis/<KEY>/analysis/causation.json \
  --file <shot> [--file ...] --dry-run
```

**Done when:** `analysis/jira-comment.md` follows
[jira-comment.md](references/jira-comment.md), causal preflight accepts the draft and
ledger, and dry-run prints the wiki body. Invalid or overstated evidence stops before
credentials, attachments, or Jira requests.

**Stop:** show the human the draft path and ask them to inspect the generated evidence mapping and source artifacts.
Artifact existence/readability is not semantic proof, and
no mechanical gate guarantees artifact truth. Wait for `post it` / `approve` — do not publish until
they approve.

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
- [references/attachment-review.md](references/attachment-review.md) — complete attachment ledger, safe archive boundary, blocked evidence
- [references/complaint-identity.md](references/complaint-identity.md) — customer-complaint contract, evidence layers, complaint lock, borrowed reconstruction, reproduction equivalence
- [references/reproduce.md](references/reproduce.md) — session name, inventory-first selection, default lab, BI Web login
- [references/inspect.md](references/inspect.md) — correlated network/console capture, runtime layer, source RCA
- [references/classify.md](references/classify.md) — independent scope/change axes, causal status, PR roles, owner routing
- [references/jira-comment.md](references/jira-comment.md) — compact drafts and legacy compatibility
- [references/publish.md](references/publish.md) — causal preflight, attach then API v2 wiki, approve-to-post

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "customer-defect-analysis" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

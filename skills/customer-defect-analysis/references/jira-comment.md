**Purpose:** Contract for `analysis/jira-comment.md` and the reusable
[`templates/jira-comment-draft.md`](../templates/jira-comment-draft.md) scaffold.
**Related:** [../SKILL.md](../SKILL.md), [./classify.md](./classify.md),
[./publish.md](./publish.md)

Write Markdown only. Do not put tokens, cookies, API keys, unused-env credentials,
thumbnails, internal speculation, or a causal conclusion outside **Investigation
result** and **Regression assessment**.
Classification lives in `analysis/causation.json`. Do not paste the generated hyp-id
dump into the Jira comment. There is no separate introducing-PR heading; do not add one.

## Reproduced

Use one `## Investigation result` heading, then these `###` headings in this exact order.

## Investigation result

State the confirmed investigation outcome. The confirm prompt at the
[reproduce.md](./reproduce.md) confirm gate must quote `lock.primary`
(`surface`, `objectKind`, `symptom`) verbatim. `reproduced` / `yes` applies only to that statement. Do not ask whether a secondary observation matches the ticket.
Confirm is not at publish approve.

The first paragraph or **Result:** line must restate `lock.primary` surface,
objectKind, and symptom, and must clarify regression using exactly one of: proven
regression, suspected regression, or not a proven regression. That phrase must
match `changeStatus`: `proven-regression` ↔ proven regression,
`suspected-regression` ↔ suspected regression, `no-regression-evidence` or
`unresolved` ↔ not a proven regression. Secondary observations cannot appear in
the Result line as the defect.

Do not name an introducing PR (`introduced by`, `introducing PR`/`commit`/`change`, or a
GitHub pull URL) in Investigation result unless the ledger has a validated
`introducing` candidate.

### Environment and fixture

Name the safe environment and selected reusable fixture or reviewed artifacts. For
reproduce-and-diagnose, include one labeled block per used login. Write **In-house:**
and **Ticket env:** exactly. Each used block must include Project, User, and Password.
In-house-only is valid; Ticket env is required only when that login was used.
Artifact-only Environment stays credential-free. Do not put tokens, cookies, API keys,
or unused-env credentials in this section.

### Detailed reproduction steps

Give the paste-ready, numbered in-house steps with a positive control and failing action.

### Actual result

State the observed result with its evidence locator.

### Expected result

State the supported expected behavior with its contract evidence locator.

### Network findings

When reproduced, summarize redacted, action-correlated network evidence. Do not infer a
layer from one HTTP status alone.

### Discriminating control

Name the control that distinguishes the failing path from a passing path.
Secondary observations from `lock.secondary` belong here or under an optional
Related observation heading immediately after this section. They cannot replace
the Result.

### Code-path findings

For reproduce-and-diagnose, this section must exactly match `renderCodePathFindings` of
`analysis/smoking-gun.json`. Keep this concise and human-readable. Do not paste the
generated hyp-id ledger projection here. Do not call the located line an introducing PR.
Artifact-only drafts do not require a smoking-gun record.

### Deployment lineage

For reproduce-and-diagnose, this section must exactly match `renderDeploymentLineage` of
`analysis/deployment-lineage.json`. Artifact-only drafts do not require a deployment-lineage record.

### Regression assessment

Project the ledger axes as a short backtick list matching `analysis/causation.json`:
`` `scopeDomain`: `...` ``, `` `changeStatus`: `...` ``, `` `causalStatus`: `...` ``,
and `` `failureLayer`: `...` `` when `schemaVersion` is 2. This is not the generated
hyp-id dump.

### Regression coverage gap

Name the missing automated coverage, or state that none was identified.

### Recommended ownership

Render the evidence-backed recommended team, reason, evidence locators, confidence,
current Jira assignee, less appropriate alternatives, and the next lookup when the team
is `unknown`. The current assignee is never evidence of ownership by itself.

### Recommended next engineering checks

List concrete next discriminating checks, artifact requests, or engineering actions.

## Artifact-only

Use the artifact-only variant in the template for configuration/mobile cases. Keep the
same `## Investigation result` heading, including the regression clarification. Replace
**Detailed reproduction steps** with **In-house reproduction decision**. The decision
must explicitly say why in-house reproduction was skipped; it must not imply that an
in-house reproduction occurred. Keep the rest of the H3 list.

### Paste skeleton

Copy `templates/jira-comment-draft.md` into the run workspace. Replace only its generic
prompts with evidence-backed ticket content. Do not paste the generated hyp-id dump into
the comment.

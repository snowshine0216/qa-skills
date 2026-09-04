**Purpose:** Contract for `analysis/jira-comment.md` and the reusable
[`templates/jira-comment-draft.md`](../templates/jira-comment-draft.md) scaffold.
**Related:** [../SKILL.md](../SKILL.md), [./classify.md](./classify.md),
[./publish.md](./publish.md)

Write Markdown only. Do not put credentials, thumbnails, internal speculation, or a
causal/regression/change-attribution conclusion outside the generated section.

### Reproduced

Use these `##` headings in this exact order.

## Investigation result

State the confirmed investigation outcome without causal conclusions.

## Environment and fixture or artifact set

Name the safe environment and selected reusable fixture or reviewed artifacts. Never
include a password or secret.

## Detailed reproduction steps

Give the paste-ready, numbered in-house steps with a positive control and failing action.

## Actual result

State the observed result with its evidence locator.

## Expected result

State the supported expected behavior with its contract evidence locator.

## Code-path and artifact findings

Summarize verified source-path and artifact observations only.

## Correlated network and console evidence

When reproduced, summarize redacted, action-correlated network and console evidence and
the separately determined failure layer. Do not infer a layer from one console error or
HTTP status alone.

## Deployment lineage

Record verified deployment/version lineage, or explicitly name the evidence gap.

## Classification and causal evidence

This entire H2 section is generated. Call
`renderCausalEvidenceSection(analysis/causation.json)` with the validated ledger and
insert its output unchanged. Do not edit, paraphrase, or append text inside it. Publish
requires exact normalized equality with the renderer; it is the sole authority for
causal, regression, and change-attribution claims. There is no separate introducing-PR heading; do not add one.

## Recommended ownership

Render the evidence-backed recommended team, reason, evidence locators, confidence,
current Jira assignee, less appropriate alternatives, and the next lookup when the team
is `unknown`. The current assignee is never evidence of ownership by itself.

## Recommended next engineering checks

List concrete next discriminating checks, artifact requests, or engineering actions.

### Artifact-only

Use the artifact-only variant in the template for configuration/mobile cases. Its first
three headings are **Investigation result**, **Environment and fixture or artifact set**,
and **In-house reproduction decision**. The decision must explicitly say why in-house
reproduction was skipped; it must not imply that an in-house reproduction occurred.
Continue with actual/expected results, verified findings, the unchanged generated
classification section, recommended ownership, and next checks.

### Paste skeleton

Copy `templates/jira-comment-draft.md` into the run workspace. Replace only its generic
prompts with evidence-backed ticket content and replace each generated classification
placeholder with the exact renderer output.

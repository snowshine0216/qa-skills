**Purpose:** Human comment contract for `analysis/jira-comment.md` and
[`templates/jira-comment-draft.md`](../templates/jira-comment-draft.md).
**Related:** [classify.md](classify.md), [publish.md](publish.md)

Use the compact format for new drafts. Keep classification and detailed evidence in
`analysis/causation.json` and the workflow sidecars. Explain the fixture, symptom,
controls and limits in plain language. Keep tokens, cookies, API keys, passwords,
credential-bearing fields, internal axes and run-local evidence inventories out of comments.
Usernames are optional. Add mentions only when the user requests them.

## Compact reproduced comment

Start with a variable `## <KEY> — <fixture and symptom>` title (`#` is also accepted),
then a substantive outcome and assessment summary before these H3 sections in order.

### Environment

Link the actual environment and name the used project and fixture. For reproduction,
match the URL/project in the persisted `logins` rows; include verified builds as
`Library: <build> | iServer: <build>` matching `analysis/deployment-lineage.json`.
If builds are unresolved, state that limit and give a useful lookup in the assessment.
Credentials never belong in either comment format.

### Steps to reproduce

Number confirmed steps, including initial state, failing action and comparison.
Preserve complaint identity and equivalent-reproduction gates in sidecars. Compact
prose need not repeat `lock.surface`, `objectKind` or the symptom as literal tokens.
Keep the customer complaint as the subject; distinguish nearby observations explicitly.
The reproduce.md confirm gate uses a confirm prompt that quotes `lock.primary`
(`surface`, `objectKind`, `symptom`) verbatim. `reproduced` / `yes` applies only to that primary statement.
Do not ask whether a secondary observation matches the ticket. This is not at publish approve.

### Actual vs. expected result

Use explicit `Actual:` and `Expected:` statements with substantive descriptions.

### Code-path finding

Explain the supported code path and discriminating checks. Identify a located path or
symbol from validated `analysis/smoking-gun.json`; full metadata and evidence stay in
sidecars. Omit this section when no code analysis is available. A located line alone
never identifies an introducing PR.

### Assessment and next action

Explain what the evidence supports, what remains unverified and numbered follow-up
checks. Include the supported recommended team; for unknown ownership give a useful
lookup instead of confidence/assignee metadata. Concise follow-up may improve on a
stale `seNextCheck`; the smoking-gun, candidate-hunt and routing sidecars still validate.

The summary must say proven regression, suspected regression, or not a proven
regression, matching `changeStatus`: `proven-regression`, `suspected-regression`, or
`no-regression-evidence`/`unresolved`, respectively. Repeating the same qualification
is allowed; contradictory classification is rejected. Causal explanations belong in
the summary, Code-path finding or Assessment and next action. An established-cause
claim needs a validated established ledger. Naming an introducing change requires a
validated introducing candidate with all history, deployment, propagation and controls.
There is no separate introducing-PR heading.

Optional **Screenshots** is last. Keep captions as ordinary paragraphs following media.

## Compact artifact-only and enhancement review

Replace Steps to reproduce with **In-house reproduction decision**, explicitly stating
that reproduction was skipped and why. Code-path finding is optional when no analysis
exists. Keep Environment, Actual vs. expected result, and Assessment and next action.
Retain the actual issue key, Story/customer enhancement identity and supplied Scope
Verdict plus its explanation. An enhancement review cannot assert a proven defect or
regression. Artifact-only is a persisted intake decision, not a shortcut around a
reproduce-and-diagnose run's selection, runtime, failure-layer or equivalence checks.

## Legacy compatibility

Existing twelve-section drafts remain supported. Use one `## Investigation result`
with the regression qualification and literal `lock.primary` surface, objectKind and
symptom, then these H3 headings in order:

1. Environment and fixture
2. Detailed reproduction steps (or In-house reproduction decision for artifact-only)
3. Actual result
4. Expected result
5. Network findings
6. Discriminating control
7. Code-path findings
8. Deployment lineage
9. Regression assessment
10. Regression coverage gap
11. Recommended ownership
12. Recommended next engineering checks

Optional Related observation follows Discriminating control. How to reproduce in-house
and What we tried in-house map to the steps and decision sections respectively.
Environment uses **In-house:** then **Ticket env:** when used, with URL and Project;
User is optional and Password fields are rejected. Legacy Code-path findings,
Deployment lineage and Recommended ownership remain exact validated projections.
Regression assessment projects `scopeDomain`, `changeStatus`, `causalStatus` and v2
`failureLayer`. Causal vocabulary stays in Investigation result and Regression assessment.
Legacy next checks include the recorded SE check. Malformed legacy is never reclassified
as compact to bypass these requirements.

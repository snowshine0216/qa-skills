**Purpose:** Classify scope and change history independently, then name the owner from evidence rather than the current triage assignee.
**Related:** [../SKILL.md](../SKILL.md), [./inspect.md](./inspect.md), [./jira-comment.md](./jira-comment.md)

Authoring-editor product defects stay `reproduce-and-diagnose` on the editor
surface. `artifact-only` also covers [customer enhancement review](enhancements.md). For defects it remains customer-configuration / native-mobile skip
only; do not route an editor product defect to artifact-only. Confirmed
reproduction and diagnosis-only RCA require v2 `surface` and `objectKind` to
match the locked primary. A consumption field-group Submit against an
authoring-grid editor contract is nearby-split, not the customer case.

## Two independent axes

Record both values in `analysis/causation.json` and project them into
`analysis/root-cause.md`. Do not use the combined labels `upgrade-regression` or
`product regression`.

### `scopeDomain`

| Value | Meaning |
|---|---|
| `product-code` | The behavior reproduces in a healthy product environment and violates a contract supported by requirements, documentation, design, or an equivalent working path. |
| `upgrade-migration` | Evidence locates the failure in an upgrade, metadata update, or migration transformation. This describes scope, not change history. |
| `environment-config` | The failure depends on customer-only configuration, capacity, licensing, warehouse, deployment, or data. |
| `unsupported-capability` | Authoritative contract evidence shows the requested behavior was not supported. This is an enhancement gap unless a supported behavior also fails. |
| `unresolved` | Evidence does not yet distinguish the domains. |

Resolved domains require captured, locator-shaped proof: `product-code` requires
`expectedContractEvidence`; `upgrade-migration` requires `migrationEvidence`;
`unsupported-capability` requires `unsupportedCapabilityEvidence`; and
`environment-config` requires both `customerOnly: true` and `environmentEvidence`
containing a captured evidence locator. Customer-only wording or arbitrary prose alone
leaves scope `unresolved`. Every resolved domain also requires an observed fact backed by
a locator-shaped evidence artifact.

An in-house reproduction alone does not establish `product-code`; it rules against a
customer-only environment explanation but leaves product code versus unsupported
capability `unresolved`. Select `product-code` only when requirements, documentation,
design, a support matrix, or another authoritative source proves the expected behavior
is supported. A current in-house failure never proves historical regression by itself.
Contradictory scope evidence resolves to `unresolved`. Examples include customer-only plus equivalent
in-house failure, or both supported-contract and unsupported-capability sources—use
`unresolved`. Preserve both evidence sets and run a discriminating check; never choose a
domain by precedence.

### `changeStatus`

| Value | Meaning |
|---|---|
| `proven-regression` | An equivalent known-good state and first-bad state are captured with exact build and deployment lineage, compared against the customer-complaint contract. |
| `suspected-regression` | History alleges prior success, but the equivalent comparison or lineage is incomplete. |
| `no-regression-evidence` | The current scope is known, but no equivalent prior-good state has been demonstrated. |
| `unresolved` | Available evidence cannot determine change history. |

`proven-regression` requires `equivalenceMatrix.comparedTo` to be
`customer-complaint-contract`, plus the same action, object/template/data shape,
relevant flags/settings, and success criterion. Record exact good/bad builds,
deployments, outcomes, and evidence paths. A complete good/bad matrix without that
comparison target is not `proven-regression`. A different column type, object shape,
flag, or action is a positive control, not an equivalent release control.

## Causal status

Record one of:

- `established`: one evidence-backed supported hypothesis and at least one evidence-backed
  falsified alternative are linked by the same discriminating test, the trace reaches
  persistence or the output consumer, and that test has a qualifying controlled comparison
  or observational trace with explicit initial state and no unresolved confounders.
- `proximal-mechanism`: evidenced `trigger` and `guard-business-logic` mechanism stages
  are demonstrated, but the downstream state/output behavior is not.
- `unproven`: hypotheses remain viable without a discriminating result.
- `unresolved`: reproduction or evidence is insufficient to form a causal result.

Keep observed facts, inferences, unknowns, hypotheses, discriminating tests, mechanism
steps, and candidate changes separate. Do not turn an inference into an observed fact,
or put affirmative causal, regression, or introducing-change claims in observed facts.
An old `established` record without causal controls is not silently migrated or downgraded:
capture real control evidence or deliberately reassess the status before rendering or
publishing it. Lower-status records may retain incomplete controls as explicit proof gaps.

For fix review, compare the earlier claim, the parent diff, the repair's actual behavior,
and the remaining discriminating check. Record those facts through the existing hypotheses,
candidate roles, unknowns, and narrative sections. A different-layer repair may be a
compensating workaround; file/layer difference alone neither proves nor falsifies the cause.
Keep every untested variant outside the verified scope.

## Candidate-change roles

Classify each discovered change as `introducing`, `exposing-enabling`,
`guard-enforcement`, `incomplete-fix`, `repair`, `related`, or `unproven`.

An `introducing` PR must pass all of these gates:

1. `changeStatus: proven-regression` and `causalStatus: established` have both passed.
2. Its merge and deployment fall inside the equivalent good/first-bad window, with
   captured `firstBadWindowEvidence` rather than a self-attested boolean.
3. Its parent diff changes the demonstrated mechanism, not merely a nearby line.
4. The mechanism trace reaches the persistence or output consumer.
5. Counterfactual, differential, bisect, or revert evidence distinguishes it from viable alternatives.

Ticket links, comments, blame, and repair PRs are discovery evidence only. When a gate is
missing, record the candidate's actual role and the evidence gap; do not call it introducing.

Blame and `git log -S` hits stay `unproven` or `related` until those introducing gates pass.
The candidate hunt never assigns `introducing`.

## Team routing

Recommend the most appropriate team from evidence, not the current Jira assignee. Rank
Jira components/labels, linked feature tickets, demonstrated source ownership,
`CODEOWNERS`, and PR/change history. Record the recommended team, reason, evidence
locators, confidence, alternatives considered and why each is less appropriate. Keep the
current Jira assignee as a separate field.

When signals are weak or conflicting, set the recommended team to `unknown`, retain the
conflicting evidence, set confidence to `unknown`, and state the single next lookup. Do
not invent a team or treat an assignee as ownership evidence.

```text
recommendedTeam: <free-form team name or unknown>
reason: <why the ranked evidence supports this route, or why it conflicts>
evidence: <ticket/component, feature ticket, CODEOWNERS, source, or PR locators>
confidence: <high|medium|low|unknown>
alternatives: <team + less-appropriate reason + evidence>
currentAssignee: <Jira assignee or unknown>
nextLookup: <required when recommendedTeam is unknown>
```

## Jira projection

Record classification in `analysis/causation.json`. Project `analysis/root-cause.md`
with `renderCausalEvidenceSection`. The legacy Jira comment's **Regression assessment** is a
short axes projection (`scopeDomain`, `changeStatus`, `causalStatus`, and `failureLayer`
when schemaVersion is 2), not the generated hyp-id dump. Candidate roles and evidence
gaps stay in the ledger, including a validated `introducing` role. Investigation result
must state proven regression, suspected regression, or not a proven regression, matching
`changeStatus` as specified in [jira-comment.md](./jira-comment.md).
Never add a separate introducing-PR heading. In legacy drafts causal claim vocabulary
is allowed only in Investigation result and Regression assessment.

For new compact comments, follow [jira-comment.md](jira-comment.md): keep axes and evidence inventories in sidecars, explain supported findings, actions and limits concisely, and retain every causal proof gate.

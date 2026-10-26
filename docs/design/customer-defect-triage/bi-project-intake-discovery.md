# BI-project customer intake discovery

Status: accepted discovery; specification published as [#915](https://github.com/xuyin_mstr/qa-skills/issues/915), labelled `ready-for-agent`. The user accepted the final
Others boundary in Q8 on 2026-10-10. Started through
`mattpocock-skills:grill-with-docs`. Implementation has not started.

Retirement update: Customer Defect Trends was retired after this discovery. The
accepted Triage behavior below remains historical scope/evidence; any statement
that Trends remains available or unchanged is superseded. See
[`../../retirements/customer-defect-trends.md`](../../retirements/customer-defect-trends.md).

## User direction

BI-related customer issues now arrive in Jira project `BI` and are announced in
Teams **ENG Customer Issue Notification**. Intake, Teams notifications, and the
dashboard should consider those issues, selecting only the existing scope.
Customer issues confirmed outside the managed product/team scope, or with unclear
scope, belong in **Others** and receive untagged Teams notices with a short scope
verdict. This final decision replaces the initial silent-exclusion proposal.
Original direction and subsequent amendments are captured in `../../../drafts/inbox.md`.

## Verified facts

- Read-only Jira retrieval on 2026-10-10: [BI-1420](https://strategyagile.atlassian.net/browse/BI-1420)
  is a Library folder-navigation enhancement; [BI-1421](https://strategyagile.atlassian.net/browse/BI-1421)
  is a Google Sheets add-in grouped-visualization import enhancement. Both are
  Stories, have Affected Customers and ServiceNow linkage, and are Unscheduled.
- At discovery start, `../../../CONTEXT.md` defined Customer Defect as a Jira Defect with nonempty
  Affected Customers in BCFR, BCED, BCDA, BCVE, or BCIN. In Triage additionally
  requires an open issue and escalation or Unscheduled/support-only evidence.
- `../../../skills/customer-defect-triage/scripts/lib/source-scope.mjs` permits
  the exact five-project scope and a separate live overlay with BCSA and QAC;
  BI is rejected. The triage SKILL description of a six-project live overlay is
  inconsistent with that executable seven-project overlay.
- `../../../skills/customer-defect-triage/scripts/lib/source-policy.mjs` requires
  type Defect and an allowed project. Merely adding BI would not admit either
  supplied Story.
- `../../../skills/customer-defect-triage/scripts/lib/jira-source.mjs` discovers
  issues through Jira JQL, then hydrates by key. Tracked Teams integration is
  outbound webhook delivery, not inbound channel ingestion. The supplied channel
  identity is not established as the current webhook destination.
- `../../../skills/customer-defect-analysis/SKILL.md` investigates one issue;
  its initializer accepts a generic Jira key. It does not own automated discovery,
  Teams notification, or a dashboard.
- At discovery time, the operational triage dashboard on :4319 and manager
  Trends dashboard on :4320 had different populations. Trends included open
  and Done Customer Defects; that manager product was later retired.
- Current source-policy checks must precede attention-card construction to
  establish a no-mentions boundary; card construction itself does not enforce
  project/type eligibility.

## Accepted behavior

The user accepted Q1–Q5, amended Q6, accepted Q7, and agreed to Q8. The additive
discovery clarification was: "the discover issues just add a new scope, add a new
project of BI".

1. Discovery is additive: add Jira project BI while retaining the existing
   child-project discovery paths. BI filing alone is not proof of product/team
   ownership within scope; evaluate that ownership using ticket evidence.
2. Admit in-scope customer enhancement Stories into the operational workflow.
   Preserve the distinction between enhancements and defects; a requested
   capability is not automatically a proven product defect or regression.
3. At discovery time, the requested dashboard was operational Customer Defect
   Triage on :4319. Its intake, outgoing notifications, and rendering were the
   accepted feature scope. The statement that Customer Defect Trends on :4320
   would retain its population was superseded by the later retirement.
4. Customer issues confirmed out of scope or with unclear product/team ownership
   appear in a new **Others** section of the operational dashboard. This group is
   separate from in-scope triage and does not establish managed ownership.
5. Jira remains the discovery source. The supplied Teams channel is announcement
   context; inbound Teams reading is not part of this enhancement.
6. Send Others issues to the outgoing Teams channel without any people mentions,
   including QE suggestions, current assignees, and CSS leads. Show `Out of scope`
   or `Needs scope review` with a short evidence-based explanation or the missing
   ownership evidence. These are scope judgments, not technical RCA claims.
7. Include currently open BI customer issues, including the supplied examples,
   then follow normal incremental updates. Retain existing operational eligibility
   and notification rules where applicable. Closed historical backfill is outside
   this enhancement.
8. Use the existing notification deduplication and material-update behavior for
   new discoveries and subsequent scope verdicts. An unchanged issue/verdict
   should not generate repeated announcements. The new Others notification does
   not introduce automatic Jira comments or assignment outside the managed scope.

Retain the existing customer-evidence and operational lifecycle predicates as
the baseline. Do not broaden unrelated legacy issue types. The historical
instruction not to broaden the Trends denominator is superseded by retirement.

Others applies to qualifying customer issues, not ordinary internal BI work
items. Existing customer-evidence requirements still apply. A scheduled or already
handled in-scope issue is not an Others issue merely because it fails an existing
active-triage lifecycle predicate.

## Acceptance examples for specification

| Evidence and scenario | Expected outcome |
| --- | --- |
| BI customer Defect, confirmed managed ownership, existing active-triage predicates met | Normal triage dashboard and existing eligible notification/mention behavior. |
| BI customer enhancement Story, confirmed managed ownership, existing active-triage predicates met | Normal triage workflow with enhancement identity preserved; no automatic defect/regression claim. |
| BI customer issue, confirmed outside managed ownership | Others; Teams verdict `Out of scope` with a short evidence-based reason and zero people mentions. |
| BI customer issue, ownership evidence insufficient | Others; Teams verdict `Needs scope review` with the missing evidence and zero people mentions. |
| Ordinary internal BI Story with no qualifying customer evidence | Excluded from customer triage and Others. |
| Existing child-project customer issue | Existing discovery and eligibility behavior retained. |
| Refresh repeats an unchanged BI issue and verdict | No duplicate announcement. |
| Current open qualifying BI issue predates rollout | Included in initial discovery; normal incremental updates thereafter. |
| Closed historical BI issue | No historical backfill required. |

The user explicitly confirmed the Jira refresh workflow through dashboard
projection and queued Teams cards, plus desktop/mobile browser checks for Others.
Specification should bind tests to the shared classification used by source
projection, dashboard grouping, and notification selection. Exercise mentions
using populated assignee, CSS-lead, and QE-suggestion inputs; prove that every
Others path still produces no mention entities or rendered people tags. Retain
legacy source/lifecycle tests and verify representative desktop/mobile dashboard
states through Playwright when implementation changes the UI.

## Discovery completion

The decision frontier is empty; the user has confirmed every material product
decision raised in this interview. Implementation details such as the shared
classification seam belong to the subsequent specification and ticket workflow.
Repository facts and the two example Jira records were reviewed read-only.

## Ownership evidence caveats

The existing scope is primarily defined through team-project sets rather than
a complete product-surface map. Integrations is within the documented scope;
the repository does not establish that the separate Google Sheets add-in is
excluded. Library also has its own Google Sheets export flow. Therefore do not
exclude BI-1421 solely because its description mentions Google Sheets. BI-1420
is a Library folder-navigation request, but final admission still needs the
agreed customer, ownership, and lifecycle evidence.

## Resume

- Branch: `codex/customer-bi-intake-discovery` at starting revision `3aeff9fbc`.
- Checkout: `/Users/xuyin/.codex/worktrees/a1e6/qa-skills`.
- Ownership run: `bi-intake-discovery-20261010`; owner
  `codex-bi-intake-discovery`. Research agents have read-only authority.
- Published requirements source: [GitHub #915](https://github.com/xuyin_mstr/qa-skills/issues/915).
  The [local specification](bi-project-intake-spec.md) matches the published body.
- Publication checks: all seven required sections, 34 numbered user stories,
  path-free implementation decisions, clean whitespace, exact issue-body readback,
  and the `ready-for-agent` label passed. A bounded spec consistency review found
  an assignment-authorization ambiguity; the final spec resolves it and the
  follow-up review reported no remaining material finding.
- The user approved the four-ticket breakdown. The [published backlog and native
  blocking edges](bi-project-intake-backlog.md) are #916–#919, all native children
  of #915 and labelled ready-for-agent. #916 is the first ready ticket; #917/#918
  depend on it, and #919 depends on both. Issue bodies and edges were read back,
  and the parent body/title/labels/state remain unchanged. Reuse the accepted
  scope, examples and test boundaries without repeating the interview.
- Next route: `$mattpocock-skills:implement-spec` for #915. Implementation has not
  started; no Jira writes or live Teams campaign notices have been sent.

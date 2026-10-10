## Parent

[Spec #915 — Include BI customer issues in triage and add Others scope verdicts](https://github.com/xuyin_mstr/qa-skills/issues/915).

## What to build

Make a currently open BI customer Defect flow from Jira discovery through an
evidence-backed Scope Verdict, durable operational projection, the normal triage
dashboard, and the existing eligible attention notification path. BI is additive
to the current live child-project set. Discovery preserves qualifying outside or
unclear ownership records for the later Others slice, while this slice delivers
the confirmed in-scope path without creating new QE authorization.

First make the existing refresh orchestration testable through its current I/O
boundaries if needed, proving legacy behavior before adding the BI branch. Keep
that prefactor small and inside this vertical slice; no broad refactor is needed.

## Acceptance criteria

- [ ] Live discovery adds BI while retaining every existing live child project, including BCSA and QAC, and preserves the sealed five-project policy, historical evidence, and the separate Trends population.
- [ ] Initial BI discovery fetches all currently open customer Defects with the existing nonempty Affected Customers evidence before ownership or active-triage filtering. Outside/unclear ownership issues are not lost because they fail a legacy escalation or release predicate.
- [ ] Existing child-project issue-type admission is unchanged. Internal BI work without qualifying customer evidence and closed historical BI issues are not admitted into this customer scan.
- [ ] One shared classification carries in-scope, out-of-scope, or needs-scope-review verdict, confirmed managed domain where available, concise reason, sanitized evidence references, source revision, and policy version through durable records and the projection.
- [ ] All three verdict outcomes are preserved. The BI prefix alone never proves ownership; missing/conflicting evidence remains needs-scope-review. Google Sheets wording alone is not an exclusion rule.
- [ ] Confirmed in-scope BI Defects follow existing escalation, release, support-account, processing, attention, and inactive/reconciliation rules. Inactive in-scope issues are not misclassified as Others.
- [ ] The dashboard retains the real BI issue key/project, Jira link, issue type, assignee and processing evidence. Its normal rows and the existing attention cards use the same persisted classification.
- [ ] For BI candidate suggestions and proposed-QE tags, enforce current per-candidate restrictions before ranking/mention selection. Preserve actual-project assignment checks and all existing approval/operator restrictions; do not create authorization aliases or new roster permission.
- [ ] An otherwise eligible in-scope BI Defect with no candidate authorized for its actual project remains in normal triage, without an eligible QE proposal, proposed-QE tag, or available assignment action. It does not move to Others merely because no roster candidate matches.
- [ ] Outside/unclear records cannot leak into normal triage, actionable QE proposals, or normal tagged attention cards while the later Others presentation/delivery slice is not yet present.
- [ ] The real refresh workflow can be exercised with Jira/model/clock/Teams substitutes only at I/O boundaries and with actual temporary filesystem persistence. Legacy fixtures remain green through any thin orchestration prefactor.
- [ ] Connected RED/GREEN tests demonstrate BI Jira discovery to persisted dashboard projection to final eligible Teams payload, including complete multi-page discovery, duplicate-key deduplication across queries/pages, all verdict outcomes, empty/nonempty prior projections, cursor-after-durable-success behavior, unchanged refresh deduplication, and partial-fetch preservation of last known good data.
- [ ] Verify changed normal-triage flows on representative desktop/mobile states, retain browser evidence under the canonical primary-checkout policy, and report focused check results plus any declared gaps. Update operator discovery guidance to describe the actual additive live scope accurately.

## Blocked by

None (can start immediately).

## Parent

[Spec #915 — Include BI customer issues in triage and add Others scope verdicts](https://github.com/xuyin_mstr/qa-skills/issues/915).

## What to build

Extend the working BI customer path to enhancement Stories. A qualifying customer
Story is discovered in Jira, classified using the same scope result, persisted,
and shown or notified according to existing ownership/lifecycle rules, with its
enhancement identity preserved. Individual customer analysis retains the real BI
key, customer complaint, and enhancement identity without automatically claiming
a defect/regression or starting technical RCA for a feature request.

This slice extends the admission/type envelope established by #916. It does not
depend on Others presentation: if that slice is not yet integrated, outside or
unclear Stories are preserved through the same non-actionable classification
path as outside or unclear Defects.

## Acceptance criteria

- [ ] The BI branch admits qualifying customer enhancement Stories as well as Defects, using existing customer evidence. Existing child-project type restrictions and ordinary internal BI Story exclusion are preserved.
- [ ] Current open Stories reach classification before legacy ownership/lifecycle narrowing, and incremental updates retain the existing durable cursor and completeness behavior.
- [ ] Stories use the same persisted Scope Verdict and type-preserving projection interface as Defects; downstream consumers do not need a separate Story ownership classifier.
- [ ] An in-scope operationally eligible customer enhancement Story appears in normal triage and the eligible notification path, explicitly retaining original Story/enhancement identity and the real BI key/project.
- [ ] Enhancement wording, an unsupported capability, or a support reproduction note alone never becomes a proven defect or regression. Missing ownership evidence remains needs-scope-review.
- [ ] BI-1420 and BI-1421 are covered as sanitized customer enhancement examples, without inventing a definitive owner or excluding BI-1421 solely for Google Sheets wording.
- [ ] Preserve #916's candidate restrictions: Stories with no actual-project-authorized QE remain in normal triage without a proposed-QE tag, actionable proposal, or available assignment command.
- [ ] Individual customer-analysis initialization/intake and any changed draft guidance retain BI identity, enhancement identity and Scope Verdict where supplied. An enhancement does not automatically start defect RCA; equivalent-reproduction, evidence and approve-to-post controls are preserved.
- [ ] Outside/unclear Stories and internal Stories cannot trigger unintended normal triage, QE tags, assignment, automatic Jira comments, or causal claims. Qualifying outside/unclear Stories remain available to the generic Others consumer.
- [ ] Connected RED/GREEN tests demonstrate a BI customer Story through discovery, durable projection, dashboard and eligible card output, alongside internal-Story, unclear-scope, no-authorized-QE, and legacy-type regression cases. Reuse individual-analysis intake/draft/publish checks for changed boundaries.
- [ ] Verify changed Story views on representative desktop/mobile states and execute relevant individual-analysis validation/self-tests; retain browser evidence and focused check results using the canonical output policy.

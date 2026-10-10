## Parent

[Spec #915 — Include BI customer issues in triage and add Others scope verdicts](https://github.com/xuyin_mstr/qa-skills/issues/915).

## What to build

Turn qualifying BI customer records with confirmed outside or unclear ownership
into a visible Others section and corresponding outgoing Teams notices. The
dashboard and final Teams payload show the same stored Scope Verdict and short
evidence-based explanation, without any people tags or QE/assignment actions.

Consume #916's shared customer/type/verdict envelope without another classifier or
issue-type-specific admission rule. A BI Defect is a complete standalone
Jira-to-Others-to-Teams demonstration; the same consumer handles enhancement
Stories once #917 adds their admission, so #917 is not a prerequisite.

## Acceptance criteria

- [ ] Out-of-scope customer records show Out of scope with a short evidence-backed reason; unclear ownership records show Needs scope review with the missing/conflicting ownership evidence.
- [ ] Both outcomes appear in a distinct Others section on the existing operational dashboard and generate a notice through the actual outgoing notification orchestration. A card helper that no refresh path calls is insufficient.
- [ ] The dashboard row and card retain issue key/Jira link, summary, original issue type, and the same Scope Verdict/reason from the shared persisted result. No consumer independently reclassifies the ticket.
- [ ] Others notices use the existing configured outgoing Teams integration and environment-based configuration. Do not add inbound Teams reading or change the destination from the announcement-channel URL.
- [ ] A qualifying record outside the legacy escalation/release/support-only active-triage predicate can still enter Others and its untagged notice path. Scope disposition is not conditional on qualifying for normal tagged attention.
- [ ] Final Others payloads contain no generated people tags and no Teams mention entities, even when an assignee, CSS lead, approved high-confidence QE suggestion, and matching mention-directory entries are populated.
- [ ] Ticket/excerpt text containing mention-shaped content cannot introduce a rendered people tag or mention entity in either verdict path. Verdicts remain ownership judgments rather than technical RCA claims.
- [ ] Others has no actionable QE proposal or assignment control and is excluded from existing active-triage counts. A new section does not become a fifth active-triage summary or separate issue workspace.
- [ ] Internal BI work without customer evidence remains outside Others. In-scope scheduled/already-processed issues and in-scope issues without authorized roster candidates are not moved to Others solely for those reasons.
- [ ] Use existing material-delta/outbox/receipt mechanisms: announce a new Others issue or meaningful scope change once, and do not re-announce an unchanged verdict because evaluation time changed. Preserve existing initial-baseline and delivery-failure handling.
- [ ] Connected RED/GREEN tests originate in captured BI Jira Defect evidence and prove persistence, Others grouping, matching final Teams verdicts, and zero people tags/entities. Exercise the type-preserving consumer contract with admitted enhancement-shaped records without making Story query admission a dependency.
- [ ] Real desktop/mobile browser checks verify Others next to normal triage, empty/nonempty Others states, readable reasons, Jira navigation, absent assignment actions, unchanged active counts, and refresh updates. Retain canonical browser evidence.
- [ ] Update operator guidance to distinguish Others from active triage and to explain the final untagged verdict behavior; retain historical seals and the separate Trends population unchanged.

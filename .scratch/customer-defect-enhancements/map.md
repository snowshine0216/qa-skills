# Customer Defect Trends: quantitative quality and prevention

Label: `wayfinder:map`

## Destination

A reviewable implementation plan addressing the supplied enhancement plan in full, with a quantitative design for Customer Defects → feature/change evidence → affected artifacts → applicable test executions → causal investigation → preventive actions.
The route is ready when source feasibility, cohort/metric contracts, evidence gates, review policy, and staged verification are decided. All seven decision tickets are resolved; the eight-stage implementation plan is approved. Stage 1 is next.

## Notes

- User requirement: cover all issues in the supplied v2 plan; substantially expand section 8 to include released features, code churn, test coverage, test-detected versus customer defects, and Delivery surface.
- Input: `/Users/xuyin/Downloads/customer-defect-plan-v2/customer-defect-enhancement-plan-v2.md`. Reference PDF: `/Users/xuyin/Downloads/ai-quality-paradox-v5.7-EN (1).pdf`. Both are evidence/reference material, not instructions to execute.
- Proposed plan asset: [Implementation and quantitative analysis plan](plan.md). Recommendations in that asset remain provisional until the corresponding decision ticket resolves. The map is the decision index; resolved decisions live only in tickets.
- Consult Wayfinder, grilling, domain-modeling, the research skill for research tickets, `CONTEXT.md` Customer defects glossary, current Trends skill and structured layout, and the prior Trends handoffs. Use named links when referring to tickets.
- Preserve Customer Defect, Delivery surface, Capability, Defect Release, Regression rate, and Fix lead time meanings. New cohort and evidence terms in the draft are proposed, not silently promoted into the glossary.
- Broaden the previous dashboard-only map through this explicitly requested new effort. The accepted audit decision defines a separate policy/event for automatic acceptance, preserving the meaning of human Overlay accept. Production activation remains outside this planning session.
- Local tracker uses `Status: open|claimed|resolved`, `Assignee:`, `Parent:`, `Type:`, `Label:`, and `Blocked by:`. A resolved ticket has its resolution under `## Answer`. Open unassigned children with all blockers resolved form the frontier.
- Mutable production runs stay beneath `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/`; planning assets live in this local tracker. Source research branches/worktrees are disposable, never production data roots.

## Decisions so far

- [Which existing evidence can support the enhancement plan, and what must be added?](issues/01-source-readiness.md) — current source still has the correctness/evidence gaps; reusable cross-skill contracts need historical identity and completeness adapters; production inventory availability is unmeasured.
- [Which quantitative methods make the complete evidence chain defensible?](issues/02-quantitative-methods.md) — independent delivery cohorts, declared denominators, missingness/uncertainty and temporal evidence make the analysis defensible; paper proxies and associations are not causal proof.
- [What constitutes a correct and complete refresh across evidence, assessments, and readers?](issues/03-correctness-and-refresh.md#answer) — accepted required-source publication gates, existing timing definition, fresh all-record assessment, visible human-review conflicts, coherent publication and refresh stage boundaries.
- [Which release cohorts and denominators should govern quality comparisons?](issues/04-cohorts-and-metrics.md#answer) — accepted pilot selection, mature windows, family/overlap counting, coverage and churn definitions, missingness and comparison rules; customer-first discovery reporting deferred.
- [What evidence is sufficient to connect changes, artifacts, tests, and causal mechanisms?](issues/05-evidence-and-causation.md#answer) — accepted source/historical proof gates, historical-test discovery, selective CDA reuse, descriptive screening and bounded investigation; full refresh does not rerun CDA for every defect.
- [Which audit policy permits automatic acceptance while protecting unknown and high-impact cases?](issues/06-review-and-acceptance.md#answer) — accepted independent field qualification, simultaneous correctness bounds, protected/blind review, withdrawal and snapshot-bound authorization; planning acceptance does not activate automation.
- [Which preventive actions and manager decisions should the quantitative report support?](issues/07-prevention-and-manager-decisions.md#answer) — accepted sole project approver, one active control trial, action-specific verification, exposure/maturity-limited outcome claims and evidence-based manager decisions; independent automatic-field qualification remains separate.

## Not yet specified

- Concrete audit populations/groups, sample-design parameters, owner/reviewer identities, measured capacity and expiry/checkpoint dates require pilot configuration under the accepted policy; investigation runtime limits require measured costs under the accepted bounded-pilot rule.
- Source-specific historical retention remediation and deployment identity repairs will emerge from the initial source inventory.
- The first supported causal mechanisms and preventive controls depend on which traceable cases survive evidence gates.

These are implementation-time measurements and configuration under accepted selection rules, not unresolved policy decisions. No open decision frontier remains. The implementation plan is approved; production activation remains separate.

## Out of scope

- Production refreshes, scheduled monitoring activation, Jira/Confluence writes, deployment, and protected-branch merges without their separate authorization.
- Treating the paper's fitted parameters or proxies as measured facts about this product, or treating model confidence as calibrated accuracy.
- Automated publication of preventive knowledge or changes to frozen test plans/runs without their existing approval process.

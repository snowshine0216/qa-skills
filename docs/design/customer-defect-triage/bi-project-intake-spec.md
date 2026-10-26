## Problem Statement

Retirement update: This specification records the BI intake feature accepted
before Customer Defect Trends was retired. Its Triage requirements and executed
evidence remain historical; its Trends preservation requirements and checks are
superseded. See
[`../../retirements/customer-defect-trends.md`](../../retirements/customer-defect-trends.md).

BI-related customer issues are now filed in Jira project BI instead of only the
existing child projects. The operational Customer Defect Triage workflow discovers
a fixed set of child projects and requires Jira type Defect, so BI customer issues
are missed by its intake, dashboard, and outgoing Teams notifications. Simply
adding BI to the project list is insufficient: the supplied examples,
[BI-1420](https://strategyagile.atlassian.net/browse/BI-1420) and
[BI-1421](https://strategyagile.atlassian.net/browse/BI-1421), are customer
enhancement Stories.

Project BI also contains work outside the managed product/team scope. Operators
need those customer issues classified visibly without assigning responsibility to
the wrong people. Confirmed out-of-scope and unclear-scope issues must appear in
Others and receive an untagged Teams notice with a short Scope Verdict.

## Solution

Add BI as an additional Jira discovery source while retaining all existing
child-project behavior. Discover current open BI customer Defects and enhancement
Stories, then follow normal incremental updates. Establish the affected
product/team scope from ticket evidence rather than the BI prefix.

Confirmed in-scope issues follow the normal operational triage workflow and its
existing eligibility, proposal, assignment, and notification controls. Confirmed
out-of-scope issues and issues whose scope cannot be established appear in a new
Others section on the operational dashboard. Send Others notices through the
existing outgoing Teams integration, with either Out of scope or Needs scope
review and a short evidence-based explanation, without any people tags.

Keep enhancement identity distinct from a proven defect or regression. Jira
remains the discovery source; inbound Teams message reading is outside this
feature. The separate Customer Defect Trends population was outside the feature
at acceptance time and has since been retired.

## User Stories

1. As a triage operator, I want BI added to Jira discovery, so that customer issues filed in the new project are not missed.
2. As a triage operator, I want existing child projects retained, so that the filing change does not interrupt their current workflows.
3. As a triage operator, I want current open BI customer issues included on initial discovery, so that existing unresolved requests are visible immediately.
4. As a triage operator, I want subsequent BI updates discovered incrementally, so that the dashboard stays current without repeated historical scans.
5. As a triage operator, I want recently closed tracked BI issues reconciled, so that resolved issues do not remain incorrectly active.
6. As a triage operator, I want Jira to remain the discovery source, so that intake does not depend on reading announcement-channel messages.
7. As a triage operator, I want qualifying BI customer Defects considered, so that the project change does not exclude actual customer defects.
8. As a triage operator, I want qualifying BI customer enhancement Stories considered, so that requests such as the supplied examples can enter the operational workflow.
9. As a triage operator, I want ordinary internal BI work excluded, so that the customer workflow does not become a general BI backlog.
10. As a triage operator, I want existing customer-evidence requirements preserved, so that customer membership is not inferred from a project name alone.
11. As a triage operator, I want product/team scope determined from ticket evidence, so that BI filing does not imply responsibility for every issue.
12. As a triage operator, I want ambiguous ownership represented as Needs scope review, so that missing evidence is not disguised as confirmed exclusion.
13. As a triage operator, I want confirmed exclusions represented as Out of scope, so that their ownership disposition is clear.
14. As a triage operator, I want scope reasons grounded in evidence, so that I can understand and review the disposition.
15. As a triage operator, I want the original Jira issue type preserved, so that an enhancement request is not presented as a proven defect or regression.
16. As a triage operator, I want confirmed in-scope BI issues evaluated by the existing operational lifecycle rules, so that eligibility remains consistent across filing projects.
17. As a triage operator, I want current assignee and processing evidence retained, so that the filing change does not erase existing ownership or work history.
18. As a triage operator, I want approved roster and assignment restrictions preserved, so that adding BI does not grant new assignment authority.
19. As a triage operator, I want an Others section separate from active triage, so that ownership uncertainty and confirmed exclusion remain visible without implying eligibility.
20. As a triage operator, I want Others rows to show a Jira link, issue summary, issue type, and Scope Verdict, so that I can understand a ticket and inspect its source.
21. As a triage operator, I want in-scope issues that fail an active-triage lifecycle rule kept distinct from Others, so that scheduling or prior processing is not misreported as out-of-scope ownership.
22. As a triage operator, I want the same Scope Verdict used by the dashboard and Teams, so that the two surfaces cannot independently disagree.
23. As a triage operator, I want Others issues announced through the existing Teams integration, so that excluded and unclear customer tickets are still visible to the channel.
24. As a channel reader, I want Others notices to show Out of scope or Needs scope review with a short explanation, so that I understand the disposition without reading a full investigation.
25. As a channel reader, I want Others notices to contain no people tags, so that neither assignees, CSS leads, nor suggested QEs receive misdirected alerts.
26. As a channel reader, I want an unchanged issue and verdict to avoid repeated announcements, so that refreshes do not create notification noise.
27. As a channel reader, I want material changes to a scope disposition reflected through the existing notification machinery, so that I see meaningful updates rather than stale judgments.
28. As a triage operator, I want later ownership evidence to update an issue's grouping, so that an unclear issue can become managed triage or a confirmed exclusion.
29. As a triage operator, I want failed discovery to retain the last known good projection and expose existing health information, so that an incomplete scan does not look like a successful empty result.
30. As a triage operator, I want Others readable on desktop and mobile, so that the additional section works in the same environments as the current dashboard.
31. As an investigator, I want BI issue keys and enhancement identity retained by the individual customer-analysis workflow, so that an investigation does not misstate an enhancement as a product failure.
32. As an investigator, I want existing reproduction and publish approval controls retained, so that expanded intake does not bypass investigation evidence or Jira posting approval.
33. Historical accepted story, superseded by the later retirement: as a manager, I wanted the separate Customer Defect Trends population unchanged, so that its existing defect-based metrics retained their meaning.
34. As a maintainer, I want historical source-policy seals and evidence preserved, so that expanding live discovery does not rewrite previously verified cohorts.

## Implementation Decisions

1. **Additive live discovery.** Extend the live discovery policy with project BI. Preserve the existing exact historical five-project scope and the current live child-project set, including the existing BCSA and QAC overlays. Use a successor live policy/version rather than rewriting sealed historical source contracts or evidence.
2. **Project-specific issue admission.** The BI discovery branch considers Jira Defects and customer enhancement Stories with the existing nonempty Affected Customers evidence. Existing child-project issue-type admission stays unchanged. Preserve original issue type and customer enhancement identity; the BI prefix, a ServiceNow reference alone, or a support reproduction note must not silently substitute for the agreed admission criteria.
3. **Discover before narrowing ownership.** The initial BI scan includes all current open qualifying customer issues before product/team classification or active-triage filtering. Do not apply the legacy escalation/release predicate in a way that prevents out-of-scope or unclear BI customer issues from reaching Others. Incremental refresh and tracked-issue reconciliation must account for closure, changed ownership evidence, and loss of customer membership.
4. **One ownership classification.** Add or extend one pure classification at the intake/projection boundary. Its result carries Scope Verdict, the confirmed managed product/team domain where available, a concise rationale, sanitized evidence references, source revision, and policy version. Use three distinct outcomes: in scope, out of scope, and needs scope review. Missing or conflicting ownership evidence produces needs scope review. Project BI itself is not ownership evidence.
5. **Evidence and managed scope.** Reuse the existing managed-domain and ownership knowledge. Classify from explicit ticket evidence such as product/team metadata and the customer complaint, retaining contradictory signals. Do not create new managed teams or exclude a ticket solely because it mentions Google Sheets; Integrations is already in scope, and Library has its own Google Sheets export behavior. If classification requires model judgment, retain the repository's outer-orchestrated dispatch boundary and sanitized evidence contract.
6. **Separate scope from lifecycle.** Confirmed in-scope BI issues remain subject to the existing operational eligibility, support-account, escalation, release, processing, and attention rules. A scheduled or already handled in-scope issue is not an Others issue merely because it is inactive. Unknown eligibility fields retain existing fail-closed behavior and are not reinterpreted as proof of outside ownership.
7. **Preserve roster restrictions.** Retain the approved candidate identities, restrictions, calibrated proposal rules, recorded-operator requirements, and human assignment flow. Keep the real Jira project and issue key as BI. For newly admitted BI issues, enforce per-candidate restrictions before QE proposal ranking and proposed-QE mention selection; preserve the assignment command's actual-project checks. Confirmed managed ownership does not create a domain-to-project authorization alias or grant BI eligibility. The current roster does not authorize BI: an in-scope BI issue can therefore appear in normal triage with no eligible QE proposal, no proposed-QE tag, and no available assignment action. Do not move that issue to Others solely because the roster has no match. Never synthesize approvals, change Jira project identity, or infer historical processing solely from the new classification. Any later extension of per-candidate BI assignment authorization is separate work.
8. **Persist and project the verdict once.** Carry the shared classification and enhancement identity through existing sanitized source records and the operational projection. Dashboard grouping, proposal eligibility, notification selection, and cards consume that result. Consumers must not reclassify independently. Retain existing completeness checks, cursor advancement after durable success, and last-known-good behavior.
9. **Others presentation.** Add a distinct Others section to the existing operational dashboard. Show issue key/Jira link, summary, original issue type, Scope Verdict, and brief explanation or missing evidence, using current freshness and responsive conventions. Keep Others out of existing active-triage counts and assignment/proposal actions. This is a section within the current page, not a separate issue workspace or a fifth active-triage summary.
10. **Others notifications.** Extend material-delta selection and the existing Teams delivery path to announce new Others issues and material changes in their scope disposition. Cards show the ticket link and summary, original issue type, verdict, and short scope explanation. Omit all generated people tags, Teams mention entities, and actionable QE suggestions for Others, regardless of populated assignee, CSS-lead, or proposal data. Keep regular in-scope mention behavior subject to existing eligibility controls.
11. **Delivery consistency and deduplication.** Reuse existing delta identity, outbox, receipt, retry, and inclusion mechanisms. An unchanged classification must not create a new announcement merely because evaluation time changes. Route changed classifications through the same projection/notification boundary. Use the existing configured outgoing Teams destination and environment-based configuration; the supplied announcement-channel link does not establish a new inbound reader or a verified webhook destination.
12. **Individual investigation compatibility.** Keep generic BI issue-key support in customer analysis. Update its operator guidance and relevant intake/rendering boundaries as needed to preserve enhancement identity and Scope Verdict. Intake expansion must not automatically start defect RCA for an enhancement, weaken equivalent-reproduction proof, or bypass approve-to-post gates.
13. **Reuse repository boundaries.** Extend the source/JQL ingestion, operational ownership projection, dashboard view, notification delta/card/delivery, and individual investigation guidance at their existing boundaries. Keep transformations pure, side effects in existing adapters, and domain code/tests in mirrored structured subtrees. Reuse shared environment, output, Jira, and Teams clients. Production records remain at the canonical primary-checkout output root; tests use injected temporary roots.

## Testing Decisions

1. **Approved test boundary.** The user confirmed the Jira refresh workflow through the dashboard projection and queued Teams cards, plus desktop/mobile browser checks for Others. Prefer this highest workflow boundary over disconnected tests of implementation internals.
2. **Real workflow with boundary substitutes.** Exercise production ingestion, classification, projection persistence, material deltas, outbox selection, and Teams payload construction together. Substitute only Jira/network, clock, model-dispatch results when needed, and final Teams transport at their existing boundaries; use real temporary filesystem state. If the deployed driver cannot yet be exercised safely with injected boundaries, expose a thin orchestration seam there rather than inventing separate classification APIs for every consumer.
3. **Prior art and limitation.** Existing suites separately test injected Jira ingest and durable cursors, temporary hour-projection persistence, refresh wiring and attention-card delivery, and outbox deduplication. Reuse those fixtures and adapters. Their current source-text wiring assertions and cards built from hand-authored projections do not prove the connected Jira-to-projection-to-card workflow; the feature requires executed behavioral coverage of that connection.
4. **Admission and discovery cases.** Cover BI plus all existing live child projects; BI Defect and customer enhancement Story; missing customer evidence and internal Stories; all current open BI candidates even when outside the legacy escalation/release query; changed/tracked issues; closed historical issues omitted from backfill; complete pagination and deduplicated keys; failed hydration/partial fetch retaining the previous projection and cursor guarantees.
5. **Ownership and lifecycle cases.** Cover confirmed managed ownership, confirmed outside ownership, insufficient/conflicting evidence, original BI identity, preserved enhancement type, normal escalation/support-only/release/processing rules, and an in-scope inactive issue that must not move to Others merely due to lifecycle. Assert that roster restrictions and approvals are not expanded implicitly. Populate otherwise strong QE ranking signals on an in-scope BI fixture whose actual project is excluded by every candidate restriction: it remains in normal triage, with no eligible QE proposal/tag/assignment, rather than moving to Others or treating a managed domain as authorization.
6. **Cross-surface acceptance matrix.** The connected workflow must produce the following observable outcomes from the same captured ticket evidence:

   | Scenario | Dashboard outcome | Teams outcome |
   | --- | --- | --- |
   | BI customer Defect, in scope and operationally eligible | Normal triage with original issue identity | Existing eligible notification and mention rules |
   | BI customer enhancement Story, in scope and operationally eligible | Normal triage, explicitly an enhancement | Existing eligible rules; no proven defect/regression claim |
   | In-scope BI issue has no candidate authorized for its actual project | Normal triage with no eligible QE proposal or assignment action; not Others | No proposed-QE tag; other existing eligible attention behavior retained |
   | BI customer issue, confirmed out of scope | Others, Out of scope and concise reason | Linked ticket and same verdict; zero people tags/entities |
   | BI customer issue, insufficient ownership evidence | Others, Needs scope review and missing evidence | Linked ticket and same verdict; zero people tags/entities |
   | Internal BI Story without qualifying customer evidence | Neither active customer triage nor Others | No customer-issue announcement |
   | In-scope issue fails existing active-triage lifecycle rules | Existing inactive/reconciliation behavior, not Others | Existing lifecycle-based behavior |
   | Existing child-project customer issue | Existing grouping and lifecycle behavior | Existing notification behavior |
   | Repeated unchanged refresh | Stable grouping/verdict | No duplicate announcement |
   | Material ownership change from unclear to in scope | Leaves Others; normal lifecycle re-evaluated | Material change handled once; mentions only when newly eligible |
   | Current open BI customer issue predates rollout | Included in initial discovery with appropriate grouping | Existing initial-discovery/material-delta behavior |
   | Failed or incomplete fetch | Last known good data and existing health indication | No new announcement based on incomplete data |

7. **Prove no tags at the payload boundary.** Populate assignee, CSS-lead, accepted high-confidence QE proposal, and mention-directory matches in Others fixtures. Assert both the absence of rendered/generated people tags and empty Teams mention entities in the final payload. Include ticket content containing mention-shaped text so copying excerpts cannot accidentally introduce a tag. Check both Out of scope and Needs scope review paths and later updates.
8. **Material changes and retry behavior.** Cover unchanged repeat refreshes, repeated unchanged verdicts at different evaluation times, scope transitions, delivery failure/retry, persisted deduplication inputs and receipts, and empty/nonempty prior projections. Initial current-open discovery must not silently drop eligible rows; notification behavior must retain the existing initial baseline semantics.
9. **Individual analysis regression.** Verify BI initialization and artifact identity, enhancement-aware drafting, retained reproduction and publish gates, and no automatic Jira mutation for Others notices. Reuse existing intake, draft, and publish tests when those boundaries change.
10. **Browser evidence.** Use the existing real-browser fixture/server and operational dashboard journeys to verify Others alongside active triage on representative desktop and mobile layouts. Verify readable verdicts/reasons, Jira navigation, no assignment actions on Others, unchanged active counts, empty Others state, and updated grouping after refresh. Save desktop/mobile evidence through the canonical primary-checkout browser output policy.
11. **Verification discipline.** The original feature required RED/GREEN tests at the selected behavioral seam, focused domain checks, integrated project tests/typechecks where available, independent Standards and Spec review, and real browser verification. Historical sealed-source evidence remains historical evidence. Trends population checks are not an active post-retirement acceptance gate. The spec does not claim these feature tests have already passed.

## Out of Scope

- Reading or ingesting Teams channel messages, adding Microsoft Graph integration, or changing the outgoing webhook destination solely from the supplied announcement-channel URL.
- Replacing or removing existing child-project discovery, broadening unrelated legacy issue types, or treating all BI backlog items as customer issues.
- Adding managed product teams, new assignee identities, per-candidate BI assignment authorization or domain-to-project authorization aliases, automatic assignment outside the existing approved flow, or loosening approval policies.
- At feature acceptance, changing the separate Customer Defect Trends population, release-cohort metrics, regression denominator, or manager dashboard was out of scope. That preservation requirement was superseded by the later retirement.
- Closed historical BI backfill, rewriting sealed historical evidence or approvals, and recreating production data under managed worktrees.
- Automatic RCA or regression claims for enhancements, a new browser reproduction engine, automatic Jira comments for Others notices, or bypassing existing investigation/publish gates.
- Redesigning the whole operational dashboard, adding a separate issue workspace, changing application authentication or hosting, and adding a new scheduler or GitHub Actions workflow.
- Production activation, sending live campaign notifications, protected-branch merge, or release as part of writing/publishing this specification.

## Further Notes

- This specification synthesizes the accepted Q1–Q8 discovery and the user's explicit clarification to add BI as another project. The final Others decision supersedes earlier silent exclusion for confirmed out-of-scope issues as well as silent holding of unclear issues. The user separately confirmed the proposed workflow and browser test boundaries.
- BI-1420 is a Library folder-navigation enhancement and BI-1421 concerns grouped visualizations in the Google Sheets add-in. Read-only Jira review confirmed both are Stories with customer evidence and Release Unscheduled. Their descriptions establish discovery and enhancement examples, not a final managed-domain verdict; do not invent definitive ownership from these summaries.
- The executable live source includes BCSA and QAC beyond the sealed five-project set, while existing skill prose describes a six-project overlay. Keep the executable prior live behavior and clarify that documentation when describing the additive BI policy; do not silently reduce discovery or alter the historical seal.
- The existing hourly notification path is primarily attention-entry oriented. Adding Others requires observable wiring through that path or its existing notification orchestration, not merely a new card helper that nothing calls. Tests must distinguish refresh orchestration from separately tested pure helpers.
- Current live candidate restrictions permit the five sealed projects plus BCSA, but not BI or QAC. Source discovery and confirmed managed ownership are separate from candidate authorization. Existing proposal ranking does not consistently carry those restrictions into its candidate inputs; the BI path must enforce them before proposing or tagging a QE while leaving existing actual-project assignment checks intact.
- The existing outgoing webhook's actual channel identity has not been established from repository code. Implementation should verify configured destination through the existing delivery configuration before any separately authorized live notification run.
- This issue is the requirements source for subsequent ticket decomposition. It does not replace stage trust or release gates, and implementation evidence must distinguish fixture replay, browser verification, and any separately authorized live observation.

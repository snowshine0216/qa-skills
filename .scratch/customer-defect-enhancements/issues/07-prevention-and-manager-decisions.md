# Which preventive actions and manager decisions should the quantitative report support?

Type: grilling
Label: `wayfinder:grilling`
Status: resolved
Assignee: Codex (current planning session)
Parent: ../map.md
Blocked by: 04, 05

## Question

Choose initial action types, accountable owners, approval routing, matched failure-mode replay, post-action exposure windows and outcome comparison design. Review a manager view that presents measured effect sizes, evidence completeness, denominators and clickable case chains, with a separate evidence-first clerk queue. Determine what evidence makes an action verified versus merely completed, and which findings justify investment in coverage, contract tests, upgrade matrices or release-signal handling.

## Comments

### Resumed planning — round 1 recommendations (answered below)

Claimed in the existing planning worktree on 7 September 2026. Refresh, cohort, evidence and audit decisions remain accepted; this ticket and implementation approval remain unresolved. No production action is authorized by this claim.

The first decision frontier contains three independent choices. Recommendations below are proposals, not accepted policy:

1. **Initial action scope.** Support behavior/scenario/assertion improvements (including contract and upgrade checks), applicable-artifact revalidation and execution selection, release-signal/waiver handling, and evidence/traceability repair. Each proposal must name its supported gap, scope and intended check. Distinguish evidence repair from a preventive control. Unproven mechanisms may justify a bounded investigation or explicitly hypothetical control trial, but cannot be reported as proven causes. Preserve Gap-miner proposal/promotion gates and CDA proof boundaries.
2. **Accountability and approval.** Require one named accountable owner per action before approval; supporting contributors do not replace that owner. Route QA/test changes to the responsible QA/test owner, engineering controls to the component owner, release-process changes to the release owner, and evidence repairs to the source owner. Record a separate verifier for the claimed detection/evaluation result, affected owners' approval for cross-team scope, and existing Gap-miner promotion approval where relevant. Ownerless proposals remain visible and blocked. Select actual people during pilot configuration rather than inventing identities now.
3. **Supported manager decisions.** Support prioritizing evidence repair/investigation, funding a scoped control trial, expanding an adopted control, and revising or retiring an ineffective/costly control. Show impact, evidence strength/completeness, eligible scope and denominators, applicable execution/adoption, mature recurrence comparisons, uncertainty and recorded cost, with drill-through to case chains. Show a proposed next decision and its unmet evidence conditions. Managers make the decision; Trends supplies evidence. Preserve the separate clerk review surface; do not introduce automated release clearance, personnel rankings, causal savings estimates or external writes.

After these choices, resolve action-specific replay/verification, outcome evaluation and adoption/withdrawal rules, then consolidate the accepted Answer and project it into the plan/contract. Exact numerical thresholds and ownership identities must remain configuration backed by evidence, not invented production facts.

### Round 1 accepted with sole-approver amendment

The user replied: “accept above but Q2: we can't involve so many teams on this project, it's just initated by me so is that ok for me only to be the approver?”

Q1 action scope and Q3 supported manager decisions are accepted. Q2 is amended for this personally initiated pilot: the user is the sole project approver and default accountable action owner. Do not require a committee, multiple team sign-offs or a separate human verifier for every preventive action. Record the user's approval against the exact proposal/version and the evidence reviewed; retain existing Gap-miner approval/promotion steps with the user acting as approver where authorized. Implementation can be performed by the user or delegated execution, while accountability stays explicit.

Approval of a proposal or trial in Trends does not establish authority to change another team's production system or release process. Actions requiring unavailable access/authority remain recommendations or blocked execution, without blocking the rest of the pilot. The user may review reproducible replay/evaluation evidence personally; label this self-review, not independent verification. A model-generated assertion alone cannot pass a proof gate. This amendment concerns preventive-action ownership/approval only; it does not silently waive the already accepted independent-review requirements for qualifying automatic field acceptance. If that separate review capacity is unavailable, automatic qualification remains pending while manual pilot work continues.

### Round 2 accepted — verification, outcomes and operating limits

1. **Verification claims.** Separate implemented, applied/executed, mechanism-detection verified and customer outcomes observed. For detection controls, require a check that detects the original fault on an applicable faulty artifact and passes on its corrected counterpart, with identities, conditions and results retained. For execution-selection or signal-handling controls, require a controlled rehearsal showing the previously missed check is selected or the known adverse signal reaches the intended decision; also record actual later adoption. Evidence repair is verified by restored identity/completeness, not by claiming defect prevention. Missing replay prerequisites leave verification blocked/inconclusive; completing the work alone cannot make it effective.
2. **Outcome evaluation.** Before viewing outcomes, declare eligible scope, actual adoption/start, matching exposure unit, recurrence definition, observation horizon and checkpoint. Use the accepted mature-window policy and choose the primary horizon from measured lag. Report adoption, executed controls and mature recurrence with counts, denominators, missingness and recorded cost. Use comparable cohorts where available, describing observed associations within the accepted method limits. Missing exposure or immature observation means inconclusive benefit; zero reported recurrence alone cannot establish prevention. Do not estimate causal savings or prevented-defect totals.
3. **Solo operating limits and revision.** Start with one active preventive-control trial at a time; maintain other proposals in a visible backlog. The user records scope, effort/time budget and review checkpoint before starting, then approves expansion, revision or retirement based on evidence and cost. Record contradictory replay, material applicability changes, missed execution and burdensome false alarms; withdraw only unsupported current claims while preserving history. Revise the proposal/version and obtain the user's approval before material scope changes. No automatic batches or changes to controls outside the pilot's authority.

The user replied “accept all above”, accepting the verification, outcome evaluation and one-active-trial recommendations. This completes the prevention policy decision; overall implementation approval remains separate.

## Answer

Accepted through the first round with the user's sole-approver amendment and the final “accept all above”. This Answer consolidates the policy; earlier multi-team approval and separate preventive-action verifier recommendations are superseded. All policy tickets are now resolved. No implementation, control execution, measured benefit or production activation is implied.

### Action scope and project ownership

Support behavior/scenario/assertion improvements, including contract and upgrade checks; applicable-artifact revalidation and execution selection; and release-signal/waiver handling. Track evidence/traceability repairs separately from preventive controls. Each proposal identifies its supported gap, mechanism evidence or explicit hypothesis, affected scope and intended verification. Unproven mechanisms may justify bounded investigation or a hypothetical control trial, without becoming proven causes. Preserve CDA proof and Gap-miner proposal/promotion boundaries.

The user is the sole project approver and default accountable action owner. No committee, per-action multi-team sign-offs or separate human verifier is required for the pilot. Bind approval to the exact proposal/version/digest and evidence reviewed; retain existing Gap-miner promotion steps with the user acting where authorized. Execution can be delegated while accountability remains explicit. Personal review of reproducible verification evidence is self-review, not independent review; model assertions alone cannot satisfy proof gates.

Project approval does not grant authority to modify another team's production systems or release process. Unavailable authority/access leaves that action as a recommendation or blocked execution without blocking the rest of the pilot. The separate independent audit requirements for automatic field qualification remain accepted; unavailable independent review keeps automatic qualification pending while manual pilot work continues.

### Verification and outcome claims

Keep implementation completion, actual application/execution, mechanism-detection verification and observed customer outcomes distinct, with evidence at every transition and blocked/inconclusive outcomes visible. Detection controls must detect the original failure on the applicable faulty artifact and pass on its corrected counterpart; retain exact identities, conditions, checks and results. Execution-selection and signal-handling controls need a controlled rehearsal showing the previously missed check is selected or the known adverse signal reaches the intended decision, plus evidence of actual later adoption. Evidence repair verifies restored identity/completeness, not defect prevention. Missing prerequisites leave verification blocked/inconclusive; completion alone does not establish effectiveness.

Before examining outcomes, declare eligible scope, actual adoption/start, matching exposure unit, recurrence definition, observation horizon and checkpoint. Apply the accepted mature-window policy, selecting the primary horizon from measured reporting/detection lag. Report adoption and executed controls separately from mature recurrence, with counts, denominator members, missingness, uncertainty and recorded costs. Compare suitably matched cohorts where available and describe observational associations under the accepted method limits. Missing exposure, immature observation or insufficient evidence leaves customer benefit inconclusive. Zero reported recurrence alone does not prove prevention; do not estimate causal savings or prevented-defect totals. Preserve the accepted distinction between later independent recurrence and reuse of historical episodes.

### Solo operations and manager decisions

Start with one active preventive-control trial at a time and keep remaining proposals visible in a backlog. Before starting, the user records scope, effort/time budget and review checkpoint. Actual numeric budgets/checkpoints depend on pilot evidence and are not invented here. The user decides whether evidence and cost justify expansion, revision or retirement. Record contradictory replay, material applicability changes, missed execution and burdensome false alarms; withdraw unsupported current claims while preserving history. Material scope changes require a revised version and the user's approval. Do not chain trials automatically or change controls outside the pilot's authority.

Support decisions to prioritize evidence repair/investigation, fund a scoped control trial, expand adoption, and revise/retire ineffective or costly controls. Present impact, evidence strength/completeness, eligible scope/denominators, execution/adoption, mature recurrence comparisons, uncertainty and recorded cost, linked to case chains and denominator members. Show the proposed next decision with its unmet evidence conditions. The manager decides; the report supplies evidence. Preserve the separate clerk review surface and existing distinctions between proposed and accepted information. Automated release clearance, personnel rankings, causal savings claims and external writes are outside this planning scope.

# What constitutes a correct and complete refresh across evidence, assessments, and readers?

Type: grilling
Label: `wayfinder:grilling`
Status: resolved
Assignee: Codex (current continuation)
Parent: ../map.md
Blocked by: 01

## Question

Confirm the proposed stage boundaries and publication contract for the clear v2 requirements: same-month calendar, complete current population and discussion/history, recomputed timing, historical QA evidence, all-record reassessment, review preservation, coherent manager/clerk/export readers, rollback and migration. Decide project completion mappings and which failures permit explicitly degraded publication. Recommendations and traceability are in the plan asset; this ticket requires the accountable user's decision before implementation.

## Comments

### Continuation — 7 September 2026

Claimed in the original planning worktree. Research blockers are resolved; staged planning assets are preserved. No implementation approval is inferred from the request to continue.

First decision round sent to the user; subsequently accepted as recorded below:

1. Publication: retain the last published snapshot after incomplete required census/comments/history acquisition; allow optional QA-source gaps only as explicit unknowns with dependent conclusions withheld. Alternative: require every configured source before publication.
2. Fix lead time: preserve the glossary definition (first Done-category transition, currently Done population, resolution-date fallback when complete history has no completion event). Discover and version project status mappings; expose unmappable timing as unknown and exclude it from measured durations. A failed history fetch is not a legitimate fallback trigger.
3. Existing human acceptance: preserve accepted values and provenance when new evidence disagrees; expose the new proposal and conflict, requiring review to replace the accepted value. Alternative: temporarily make conflicted fields unknown. The selected rule must be consistent across manager, clerk, drawers and export.

### Accepted decisions — 7 September 2026

The user replied **“accept all three”** to the three recommendations above. Publication with explicit optional-source gaps, the existing Fix lead time definition, and preservation of accepted human classifications with visible review conflicts are now agreed. These decisions do not authorize implementation or automatic acceptance. Actual project status mappings remain a discoverable configuration fact, not user-supplied data.

## Answer

Resolved on 7 September 2026. The user accepted the first round with **“accept all three”** and the remaining contract with **“accept all above”**. Shared understanding is confirmed for this refresh decision; this is not approval to implement the overall plan or enable automatic acceptance.

- Required Jira census/facts/comments/history acquisition failures block publication and preserve the previous snapshot. Optional QA evidence gaps may publish explicitly unknown, with dependent conclusions withheld; old failed-to-refresh evidence cannot be presented as newly fetched.
- Keep Fix lead time as first Done-category completion for currently Done defects, using resolution-date fallback only when complete history contains no qualifying completion event. Discover and version project/workflow mappings; report unmappable or invalid timing explicitly and exclude it from measured durations. Do not invent actual status IDs.

- Full refresh requires complete current membership, required Jira facts/comments/history, recomputed clocks, and one validated current assessment outcome per active defect. Explicit insufficient-evidence outcomes may finish assessment; missing, duplicate, foreign or stale responses and pending dispatch cannot. Optional-source failures must be distinguished from historical absence, with affected conclusions withheld and source-health counts visible.
- Preserve the previous human value and provenance as the prior accepted decision when evidence conflicts. Show prior value, current conflict, new candidate and evidence change together; do not count the old value as currently verified in default verified-only aggregates. Apply the same decision/revision filters to manager, clerk, drawers and exports. Replacing the accepted value requires explicit review.
- Publish projections, review queues and sanitized exports as one validated snapshot/review revision. A failed or paused run retains the prior publication; concurrent reviews must survive refresh. Preserve historical records for inactive and re-entering defects. Shadow migration, reconciliation and rollback are required before cutover.
- Retain the sequence: stage 1 calendar correction; stage 2 snapshot/source foundation; stage 3 historical evidence; stage 4 all-record assessment and full refresh; stage 8 final reader experience and controlled cutover. Stage 2 cannot claim full refresh, and stage 4 cannot enable automatic acceptance without the separate approved audit policy. Sequence confirmation is distinct from implementation approval; the quantitative and prevention design decisions for stages 5–7 remain with their own tickets.

No new decision ticket is required by this resolution. Project mappings and source availability will be discovered under the accepted policy. Release cohorts, evidence identity/causation, audit/automatic acceptance and prevention remain separate unresolved tickets.

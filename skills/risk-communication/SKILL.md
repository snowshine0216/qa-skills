---
name: risk-communication
disable-model-invocation: true
description: Draft evidence-backed concern updates and retain separate human communication and closure proof.
version: 0.1.0
command: bash skills/risk-communication/scripts/run.sh
---

# Risk communication

Run this manual skill with an explicitly selected concern and permitted supplied
evidence. Read [the input contract](references/contracts/manual.md) for draft,
event, timing, exact review, concern decision, reopening and recovery operations.

1. Read the saved concern and its exact revision/digest. Present retained source
   coverage, review maturity and material gaps before preparing the draft.
2. Prepare a concise Jira/stakeholder draft with exact evidence references,
   proposed or unknown recipients/owner/deadline, actual creation time and gaps.
   Present its verified save receipt or unsaved pending-import export.
3. Offer accept/correct/reject/defer of the exact draft revision/digest. Import
   actual human discovery/send/acknowledgment/feedback/action/decision evidence
   separately, preserving actual event versus recording time and source actors.
4. For a concern decision, retain source-backed resolution/containment and exact
   sourced user review, or an authorized residual-risk decision with owner and
   limitations. Present specific concern state, FC/customer gaps and history.
   Append sourced contradictions as reopening events.

Review does not establish sending; acknowledgment does not establish usefulness
or closure. Missing send proof means unknown delivery. Timing uses compatible
case commitments or verified procedures, never a universal deadline. Concern
closure supplies no FC success, customer recovery, Jira transition or release
authority. This skill exposes local drafts and supplied-evidence operations only.

`self-test` runs isolated synthetic evidence in a temporary store and removes its
own fixture. It establishes software behavior, not live source/principal access,
stakeholder communication or operational readiness. Durable records use the
existing primary-root evidence store; `--fixture-root` is test scratch only.

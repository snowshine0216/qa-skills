# What Adaptive Card is dashboard-parity for an Attention entry?

Type: prototype
Status: resolved
Blocked by: 04

## Question

When a ticket **enters** Attention, send one Teams Adaptive Card (not the current JSON stub, not a screenshot). Field parity with the live-row cells: issue/company/summary, customers, priority/status/latest status, current assignee (CSS person), latest comment, last update, AI proposal + why, Jira URL. No Assign button.

Mentions: CSS-lead from [Who is the CSS-lead mention when the CSS person is not Qiong, wjiang, Menglu, Xiaoning, Mengyuan, or Nshen?](04-css-lead-outside-the-six.md) plus `proposedQePOC` when live `accepted` ≥ 80%, by corp email via `createMentionEntity` + `wrapCardWithMentions`. Routine name-free hourly cards stay for other delta kinds.

Produce a cheap card mock (markdown or Adaptive Card JSON) for:

1. Xiaoning ticket, no accepted proposal (tag yaolli only)
2. Qiong ticket, `sxiong` @ 82% (tag sxiong once)
3. Mengyuan ticket, `miyan` @ 82% (tag yaolli + miyan)

Dedupe: one card per issue entry; sitting in Attention does not re-fire every hour.

Prototype: [05-attention-teams-card.html](../prototypes/05-attention-teams-card.html)

Plan default until you reject it: one FactSet card, no Assign, mentions as in the three examples.

## Answer

Operator approved 2026-08-27: prototype 05 card shape (FactSet, live-row fields, no Assign, three mention cases). Ship that in Stage 1.

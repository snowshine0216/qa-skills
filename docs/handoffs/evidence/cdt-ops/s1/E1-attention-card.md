# E1 — Attention Adaptive Card vs prototype

Stage 1 commit: `53afe106a229f6a6fb4ac8f5679ea807d4d19e23`  
Fixture: [attention-card.json](./attention-card.json)  
Prototype: `.scratch/customer-defect-triage-ops/prototypes/05-attention-teams-card.html`

Parent re-ran A1–A3: 6 files, 78 tests, all pass. No live webhook.

| Case | Mentions in `msteams.entities` | Matches prototype |
|---|---|---|
| Xiaoning, no accepted proposal | `yaolli@microstrategy.com` only | yes |
| Qiong, sxiong @ 82% | `sxiong@microstrategy.com` once | yes |
| Mengyuan, miyan @ 82% | yaolli + miyan | yes |

Card kicker is `Needs AI or human schedule · entered`. FactSet has company/customers, priority/status/latest status, current assignee, latest comment, last update, category, AI proposal. No Assign action.

Live mentions still need `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/approvals/teams-mention-directory.json` with `decision: approved` and version `28f7aefae23aab5ad63464d28f3a3b76a62f118880aeb795d03c30ab9a2af52b`. Until then cards send without `@`.

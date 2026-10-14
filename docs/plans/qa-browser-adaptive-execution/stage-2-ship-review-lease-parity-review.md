# PL-R7 independent planning review

Date: 2026-09-29. Status: **ready for exact-scope human decision; no source implementation authorized by this review**.

## Reviewed bytes and source

| Artifact | SHA-256 |
|---|---|
| `stage-2-ship-review-lease-parity-amendment.md` | `6a8477e79955cc2997aa102525623c92ebe9fff93ca1ea890e17668d3316a267` |
| `stage-2-ship-review-lease-parity-work-items.json` | `b7744d56e543b4239cc347661b8154e9041c06112bf76db37deca915d92acee1` |
| Primary `ship-review-void-proof/final-prelanding-review.md` | `3ac8f09b6ba541e8661ef4ffa80b6d949d347d4e86009e5e35835ff4e0f55c76` |
| Current staged 213-path patch | `e4e439386e6e13f3a6ff8113cb496df1454ada2a67af1fda2ffd43ecb764c155` |

The `implementation-plan/v1` readiness checker returned `ready:true`, `semanticReviewRequired:true`, `issues:[]`, `reviewItems:[]` on the final index. The structural result is supplementary to the independent reviews below.

## Cold implementer review

The first read-only review found a missing positive v3 terminal test: a persisted `execution_v3` dispatch must be released by a real `scenario_end` event at `execution`. It also requested wrong-stage and foreign-kind controls. The revised amendment and index require those cases in the public publication and booking RED/GREEN matrix. The reviewer confirmed the exact final hashes above, the feasibility of a focused helper and fixture extraction, and no open material ownership or rollback decision. No source or plan bytes were changed by the reviewer.

## Cross-stage contract review

The first read-only review found two material issues. Current event writers set both `id` and `scenario_id` for scenario ends and both `id` and `object_name` plus `unit_kind:'auxiliary'` for auxiliary ends; a one-field match would be unsafe. All three original writable modules were also exactly 200 lines, so additions would breach the precommit module limit. The revised contract requires both identity fields, exact kind/stage/attempt, v3 stage normalization, a focused new `leaseAvailability.mjs`, and two mirrored fixture modules. It also adds `git diff --cached --check`.

The reviewer then corrected the RED identity direction: the current reader prefers `scenario_id` over `id`, so the failing case must have matching `scenario_id` and conflicting `id`. The final amendment/index use that exact input and expected failure. The reviewer rechecked their final hashes above, confirmed all material findings resolved and found no remaining cross-stage decision. No source or plan bytes were changed by the reviewer.

## Disposition

The bounded PL-R7 source/test ownership is technically ready for a human decision. Its purpose is to close the independently reproduced active-v3 and false-terminal lease breach before Stage 2 integration. No commit, push, PR, merge or new aggregate evidence acceptance is implied by this planning review. The last accepted Stage 2 packet applies only to the historical 144-path source; changed source will need a new packet and fresh acceptance under the approved Stage-2-only G1 exception.

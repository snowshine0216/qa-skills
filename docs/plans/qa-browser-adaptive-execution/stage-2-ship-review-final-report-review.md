# Stage 2 PL-R4 planning readiness review

Date: 2026-09-28. Status: **ready for exact-scope user decision; no repair source or test edited**.

| Binding | SHA-256 |
|---|---|
| [PL-R4 amendment](stage-2-ship-review-final-report-amendment.md) | `33e52ddb430d59245d1b5fd8295e41ae552075d13e55f2ab5ee64119b69416c1` |
| [PL-R4 implementation-plan/v1 index](stage-2-ship-review-final-report-work-items.json) | `12ae16972d59c8075ac2f0d8b657bf98646ff1c0a8e2f3e02835ee2043fe4c96` |
| Primary cold-implementer review `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-final-report/cold-review.md` | `dd84b9caa1580c257fcdcb4637646d1342fe80024e1c8cdea3af8c529ce52434` |
| Primary cross-stage review `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-final-report/cross-stage-review.md` | `9beeef33e87aafa91f50cc25f65515716bf2a67f3faf319483a84c14bd16e8f2` |
| Read-only public-path reproduction `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-repair/ship-rerun-adversarial-review.md` | See producing review and exact accepted-source patch `6262c65a15a112453d9c792911d49f5c15de0a5498ab4df8b1ade8b61378c6f7` |

Structural checker: `node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qa-browser-adaptive-execution/stage-2-ship-review-final-report-work-items.json --root /Users/xuyin/.codex/worktrees/e05d/qa-skills` returned `ready:true`, `semanticReviewRequired:true`, `issues:[]`, `reviewItems:[]` on the exact index above.

## Independent findings and dispositions

| Issue | Review | Material finding | Disposition and authority |
|---|---|---|---|
| PL-R4-CR-1 | Cold implementer | An immediate retry with the reproduced unterminated event-journal suffix can append an unreadable spawn event. | **Resolved** in the amendment/index: repair the malformed journal before asserting a healthy retry; no journal writer change is authorized. |
| PL-R4-CR-2 | Cold implementer | The first revision claimed `--continue` could recover an in-progress run at the final-report spawn cap. `continuationPreconditions.mjs` rejects that state and coverage v3. | **Resolved** by the plan owner: at-cap retry has the existing terminal spawn-cap error, no dispatch/completion, and no supported recovery route claimed in this amendment. Recovery needs separate scope. |
| PL-R4-CS1 | Cross-stage | The first revision promised regeneration after invalidation even when three final-report spawn attempts were already spent. | **Resolved**: under-cap retry can dispatch after journal repair; at cap the original guard stays authoritative. |
| PL-R4-CS2 | Cross-stage | Operator continuation was not an available at-cap route. | **Resolved** by the same explicit hard-stop contract and at-cap test. No fourth attempt or continuation bypass is invented. |

The cold reviewer confirmed the one production/four writable test owners and RED/GREEN fixture migration are executable. The cross-stage reviewer reconciled the PL-R23 Stage 8 status source, S2.1 Stage 9/final report readers, legacy resume fixtures, C3 filing, charter risk, and the existing spawn budget. Both terminal reports found **no open material finding** on the exact hashes in the table.

The user-accepted 144-path Stage 2 evidence packet SHA-256 `302068fab2c4115d5d699ec58b91f8f040f6c09412875bfc6a50cdcada8cff41` remains historical if PL-R4 source changes. Approval of this amendment authorizes only the five exact writable paths in its index. Implementation remains pending; changed source will require RED/GREEN, independent code review, fresh named/aggregate/full gates, source/evidence sealing, fresh aggregate human acceptance, `ship`, and `stage-done` into `codex/qbt-adaptive-execution`.

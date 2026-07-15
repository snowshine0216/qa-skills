# PROGRESS — parity recall residual follow-up

Mode: plan · Project type: non-web · Feature branch: `autodev/parity-recall-residual-followup`

## Item 001 — autodev phase row

| item | spec | grill | plan | branch | impl | drift | ship | verify | pr-review | fix | merge |
|------|------|-------|------|--------|------|-------|------|--------|-----------|-----|-------|
| 001  | ⏭️ user-provided | ⏭️ user-authored input | ⏭️ user-provided | ✅ | ✅ | ✅ | ✅ #334 | ✅ | ✅ PASS | ✅ 8b0c5422 | ⛔ operator-approval |

Loop-exit contract SATISFIED (verify PASS + review PASS + pr-review PASS). Merge gated on operator.

## Plan Tasks 0–11 (inside 001-impl)

| Task | Title | Status | Commit / evidence |
|------|-------|--------|-------------------|
| 0 | Preflight + pin protected inputs | ✅ | WORK-LOG.md (baseline inherited-red from concurrent article ownership) |
| 1 | Review-only 96-row scope audit | ✅ | b1de591a (96 rows all-eligible, firewall-clean, 15 tests) |
| 2 | ADR 0023 + bundle-v3 vocabulary | ✅ | 32ea846d (ADR + 3 CONTEXT entries, 11 presence tests) |
| 3 | Dispatch-receipt + identity primitives | ✅ | 79b4a250 (judgeDispatchReceipt.mjs 142L, 26 tests) |
| 4 | Schema-2 recall + 3-trial calibration manifests | ✅ | bb89bd55 (schema-2 manifests, calibrationReplay.mjs extract, 17 tests; wiring cal-mode deferred to T5) |
| 5 | Score 3 trials + bundle v3 | ✅ | ad23e99f (3-trial min-agreement, contracts, identity binding, bundle v3, 107 tests) |
| 6 | Calibration diagnostic + branch gate | ✅ | ab9a5505 (7-level precedence classifier, atomic sidecar, partial⇒no-aggregate, 63 tests) |
| 7 | Coverage firewall + two-round ledger | ✅ | 880d686d (3 lib + CLI, default-deny firewall, 78 tests) |
| 8 | Run 3-trial calibration (live) | ⏸ operator | needs live judge dispatch |
| 9 | Coverage round 1 (article axes) | ⏸ blocked | active concurrent article ownership |
| 10 | Fresh score + optional round 2 (live) | ⏸ operator | depends on 8/9 |
| 11 | Acceptance close-out (live) | ⏸ operator | depends on 8/9/10 |

Legend: ✅ done · ▶ in progress · ⬜ pending · ⏸ paused/deferred · ⛔ gated on operator · ⏭️ pre-completed

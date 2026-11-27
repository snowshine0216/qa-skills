# formal-integration todo

- [x] S1 model walks (`model-walks.mjs`, walks.md / walks.json for BCIN-6386-formal)
- [x] S2 trace-validation spike (`check-trace.mjs`, synthetic accept / mutated reject, Bombadil converter, DOM observer, findings note)
- [x] S3 Formal tab heatmap, rule board, storyboard, walks (Playwright desktop/mobile, light/dark)
- [x] ADR 0059 and integration-plan.md (owner direction 2026-11-25)
- [x] Integrate the three worktree branches into `feat/formal-integration`, full vitest, real-data runs, review (5 findings fixed test-first)
- [x] Handoff updated with results

## Phase 2 (resumed 2026-11-25): T1.1, T1.2, T3.1, T3.2 in parallel, then T3.5 → T3.3/T3.4/T3.6

Baseline before the phase: `npx vitest run skills/qa-test-plan skills/harness-scorecard lib/tests` 446 files, 4,499 pass.

| Slice | Owner | Acceptance | Verify |
|---|---|---|---|
| T1.1 Assumption switches | implementer (worktree) | A feature module declares each "Inference (Qn)" as a BOOLEAN CONSTANT with a `\\* SWITCH Qn:` comment; `assumption-sweep.mjs <feature-dir>` runs TLC once per combination (sequential, capped) and writes `model/decisions.md` + `formal/decisions.json` (answer combination → rules broken, shortest path length, reach targets apart); pilot module converted (Q4–Q7) and swept | unit tests (parser, combination, table), CLI subprocess test with a stub TLC, one real sweep on BCIN-6386-formal |
| T1.2 AC → rule lint | implementer (worktree) | `model/ac-map.md` maps every AC to a rule, reach target, action, or "not modelled: reason"; `check-ac-map.mjs` fails on an unmapped AC, an unknown target or an empty reason; `check-model-coverage` adds the same problems when `ac-map.md` exists; pilot ac-map written | unit + CLI tests; check on BCIN-6386-formal |
| T3.1 Fixture catalog | implementer (worktree) | `fixtures/catalog.md` + `catalog.json` for F1–F8: bug class, defects aimed at, Tutorial source report (from the inventory), build steps, inventory record shape; a pure validator with tests | validator tests; every source report resolves in `strategy-object-inventory query` |
| T3.2 Reachable controls | implementer (worktree) | `pbt/spec.ts` (formal-integration) with mouse-move-first chip "x", Remove All, drag-out, pause/resume, undo/redo, add back, Close → Don't Save, bursts, all inside the D6 blocklist; type-checks against Bombadil 0.8.0 | `tsc --noEmit` (or bombadil's own check); live able-to-fail waits for T3.5 |
| T3.5 Infrastructure | coordinator | dedicated lane account (creds only in `.env`), `APP_FORMAL_BACKTEST_ReportMode`, F1–F8 copies in its My Reports, inventory records, logout per run | REST read-back, account gate, inventory diff, password scan |
| T3.3/T3.4/T3.6 | coordinator | properties with able-to-fail; trace check of one live run; 10–30 min per fixture backtest, 2-of-3 replay gate | run logs, replay-gate output, results note |

- [x] T1.1 assumption switches (sweep + discriminating rules + `--briefing`; pilot: each of Q4–Q7 changes a rule result)
- [x] T1.2 AC → rule lint (pilot: 12 ACs, 6 "not modelled"; AC4c/AC7 mode rule is a model gap)
- [x] T3.1 fixture catalog (design + validator); built 2026-11-25 with deviations in `fixtures/built.json`
- [x] T3.2 reachable feature controls: grid able-to-fail breaks INV_GONE_STAYS_GONE at 10 s (run r6); hover-click Save bypass fixed before report runs
- [x] T3.5 infrastructure: lane `formal-backtest-1`, `APP_FORMAL_BACKTEST_ReportMode`, F1–F6 + F8 in its My Reports, inventory records (`infra/README.md`)
- [x] T3.4 trace check of a live F8 run (reject at the first paused removal: model gap or lead, see backtest-results.md)
- [x] T3.6 known-bug backtest: **gate passed** (BCIN-10869 CONFIRMED 3/3, BCIN-10870 2/3) → revisit ADR 0057 (owner decision)
- [ ] T3.3 remaining: network-failure/delay seams (10868, 10888, 10935), INV_ASK, CLICK_DROPPED, error-dialog OK inside the boundary (INV_PANELS_STAY)
- [ ] Review fixes: #1 (spec) done by the backtest slice; #2–#7 done by the coordinator

## Round 2 (owner decisions 2026-11-26)

- [x] ADR 0060: lane un-parked (supersedes ADR 0057), outside qa-test-run until T3.7 measures new findings
- [x] T1.1 decision rows pasted into the pilot briefing (check-briefing ok)
- [x] Error-dialog OK inside the boundary; INV_PANELS_STAY live (F1: 58 OKs, none left; 2 panel-loss episodes; replay inconclusive, outage)
- [x] Network seams (failTemplateUpdate, slowTemplateUpdate), INV_ASK, CLICK_DROPPED, Close path boundary (direct /edit + exact Library home, Back only)
- [x] Backtest round 2: 10868, 10888, 10935 CONFIRMED 3/3 by hand-reduced replays (controls hold); raw-window replay of 10868 0/3
- [x] Automated window reduction: `replay-window.mjs --reduce` (pre-pass, ddmin, gate + control, labels); round 3 live: 10868 and 10935 NOT_CONFIRMED (window) (raw windows do not reproduce, so ddmin never started), 10888 no raw window with its shape, positive CONFIRMED (window), negative NOT_CONFIRMED; round-2 hand-reduced verdicts superseded
- [x] Re-run F4 for BCIN-10888 with the fixed OK rule: the shape occurs (5 INV_ASK classes); its from-load window does not replay (round 4)
- [x] Round 4: rule anchors (INV_RFR_RESETS_UNDO, INV_PANELS_STAY, INV_GONE_STAYS_GONE; "no anchor" fails loudly) and `--from-load`; BCIN-10870 CONFIRMED (auto-reduced); 10869 `--reduce` NOT_CONFIRMED (auto-reduced, flaky ddmin); 10868/10888 NOT_CONFIRMED (window, from-load); 10935 NOT_CONFIRMED (window, from-load)
- [x] Round 5 (owner pick, option 1): inert-Close pre-pass (`inertSteps.mjs`); BCIN-10868 CONFIRMED (auto-reduced) 2/3 from its from-load window (control does not isolate a trigger); invalid-stop keeps the smallest reproducing candidate; lane sweep between sessions
- [ ] BCIN-10888 `--reduce --from-load` with the inert-Close pre-pass (dry run drops its 5 Closes)
- [ ] Optional: a ddmin candidate check stronger than one session (10869 was misled), or gate the smallest twice-reproduced candidate
- [x] ~~T3.7 nightly rotation~~ superseded by ADR 0061: the explicitly invoked skill qa-test-explore, measured on four new-feature pilots ([spec](../2026-11-27-qa-test-explore/SPEC.md))

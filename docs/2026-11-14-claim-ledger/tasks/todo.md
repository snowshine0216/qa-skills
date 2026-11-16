# Stage 2 todo (see plan-stage-2.md)

- [x] 1 `lib/run-receipt/` stamp + CLI (`814ae4de5`, 54 tests)
- [x] 2 Claude usage reader + cache (`ef76a03f5`, 52 tests; live: 5fa581b9 reported $23.03, 512aeefa COST_NOT_MONOTONIC)
- [x] 3 Usage source → `session-usage` rows, stamp join, §4.3 attribution, `model` fill (`e3b24fc20`, 949 tests)
- [x] Checkpoint A: a real-data collect into a temp root, with one copied fix-jobs folder stamped with session 5fa581b9, gave a session-usage row ($23.03 reported, class single, 5 rows) and fix rows with model claude-opus-5-5 from usage; collecting again wrote 0
- [x] 4 Metrics + catalog + answer key (`7a56735cd`; the answer-key amendment signed by the owner 2026-11-16)
- [x] 5 Page: cost columns + model breakdown (`e266d791a`; s2-*.png evidence)
- [x] Checkpoint B
- [x] 6 Stamps in the four skills (`929863668`)
- [x] 7 Codex usage reader (`0e76af317`; live: tokens matched total_tokens on all 23 local rollouts)
- [x] 8 Grok bot receipt text + archive reader (`53de5dd7f`; the live part waits on the owner's paste)
- [ ] 9 Live check: merged (#1206) and pulled; 4 real stamps collected 2026-11-16 (2 sessions, 34 open fix rows). Waits on the sessions exiting (Claude Code writes cost-state then), the fixes settling, and the first Grok receipt (see HANDOFF)
- [x] Checkpoint C review: three personas; fixes in `e8a3baf66`, `02edf4e34`
- [x] PR #1206 merged 2026-11-16 (`3a9743727`)

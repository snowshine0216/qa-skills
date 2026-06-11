PR: https://github.com/xuyin_mstr/qa-skills/pull/266
Mode: A
Branch: claude/qa-browser-phase2-oracle-002
Base: autodev/qa-browser-phase2-oracle-feature
Title: feat: C1 invariant oracle — operation_class + invariants.json + two-stage binding (002)

Ship tier: 2 (gh pr create) — same rationale as item 001 (per-item sub-PRs into the shared feature
branch stay release-ceremony-free; the single VERSION/CHANGELOG bump happens once at the Phase-3 final
feature→main PR). Review verdict via a dedicated fallback review subagent (tier-2 has no /ship inline
review). Cross-skill change (qa-plan-orchestrator + strategy-knowledge + qa-browser-test + strategy-test
doc); all 3 suites green (242 files / 2546 tests).

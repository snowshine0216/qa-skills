PR: https://github.com/xuyin_mstr/qa-skills/pull/267
Mode: A
Branch: claude/qa-browser-phase2-oracle-003
Base: autodev/qa-browser-phase2-oracle-feature
Title: feat(qa-browser-test): report-only defect surface + flag-gated issue filing (003)

Ship tier: 2 (gh pr create) — same rationale as items 001/002 (per-item sub-PRs into the shared
feature branch stay release-ceremony-free; single VERSION/CHANGELOG bump at the Phase-3 final PR).
Review verdict via a dedicated fallback review subagent. Report-only by default; auto-file guarded
off behind two env vars (precision measurement blocked on Plan-D — SKIPPED.md). No runStage change;
shared stageRunner untouched.

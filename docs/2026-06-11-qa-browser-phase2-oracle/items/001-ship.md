PR: https://github.com/xuyin_mstr/qa-skills/pull/265
Mode: A
Branch: claude/qa-browser-phase2-oracle-001
Base: autodev/qa-browser-phase2-oracle-feature
Title: feat(qa-browser-test): in-place persistence probe primitives (001)

Ship tier: 2 (gh pr create) — DELIBERATE. Per-item sub-PRs into the shared feature branch stay
release-ceremony-free (no VERSION/CHANGELOG bump) to avoid merge conflicts across the 3 sub-merges;
the single release bump happens once at the Phase-3 final feature→main PR (matches the team's
per-PR-to-main convention seen in Phase 1 Plans A/B/C). Because tier-2 has no /ship inline review,
the review verdict (items/001-review.md) comes from a dedicated fallback review subagent, per
ship.md tier-2 ("you MUST dispatch the fallback review subagent per review.md").

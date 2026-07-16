PR: https://github.com/xuyin_mstr/qa-skills/pull/342

# Ship

- Branch `claude/sibling-retrieval-001` → base `main` (PR shape A; feature branch `autodev/sibling-retrieval-feature` was scaffolding — the item branch contains the full change, so the PR targets main directly for a single clean review surface).
- **Not merged** — no "merge to main" opt-in this turn; PR left open for the user to review and land.
- VERSION bumped 0.15.33.4 → **0.15.34.0**; CHANGELOG entry added (matching the repo's per-skill detailed style).
- Tests green before ship: `npm run eval:sibling-retrieval` exit 0 (9/9 gates), `npm run test:vitest` 7051/7051, `npm run test:bash` pass, live Confluence smoke = exact spec numbers.
- Inline review captured in [items/001-review.md](001-review.md) — adversarial whole-branch review, 1 Critical + 4 Important + 2 Minor, all FIXED (verdict PASS-WITH-NITS, nits fixed not deferred).

31 commits, 111 files (+~10k/−864), 24 new sibling modules + shared `lib/confluence/` read client.

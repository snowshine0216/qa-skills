# 001 — Ship

Verdict: PASS

- **PR:** https://github.com/xuyin_mstr/qa-skills/pull/334 — base `main`, head `autodev/parity-recall-residual-followup`. **Not merged** (protected branch; operator approval required).
- **Fallback used:** `gh pr create` instead of the full `/ship` skill. Reason: the user's in-turn instruction "commit only explicit paths" + the **active concurrent dirty worktree** make `/ship`'s broad `git add`/VERSION/CHANGELOG operations unsafe (they would risk staging the concurrent owner's `knowledge/**`, `skills/strategy-test/**`, `parity-map.json`, `drafts/inbox.md`). Per autodev instruction-priority, the explicit user constraint overrides the skill default.
- **VERSION bump:** intentionally skipped. Root `VERSION` is `0.15.33.4`; the next-version scheme is ambiguous and a speculative bump on a feature branch during active concurrent work risks a conflict. The operator should bump `VERSION` + `CHANGELOG` at merge time.
- **Docs updated in-flight:** ADR 0023 + CONTEXT.md (Task 2) already synchronize the code; no further doc-sync gap.
- **Commit discipline:** all 10 delivery commits used explicit paths; `git status` confirms no concurrent-owned path was ever staged.

Review verdict is captured separately in `001-review.md` / `001-pr-review.md` (via `/code-review`, since the `/ship` inline-review step was not run under the fallback).

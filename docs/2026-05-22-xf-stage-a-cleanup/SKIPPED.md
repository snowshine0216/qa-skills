# SKIPPED — out-of-scope items for this run

The source [issue #212](https://github.com/xuyin_mstr/qa-skills/issues/212) explicitly out-scopes the following. These are NOT new skips invented by this run — they are the issue author's own out-of-scope section restated here for traceability.

## 1. Stages B / C / D of the XF augmentation rollout

**Blocker:** Each stage is its own PR with human-driven decisions (feature-flag flips, default-on rollout, removal of opt-in gates).
**Unblock path:** open separate issues / PRs when the Stage A cleanup (this run) is merged and verified clean.

## 2. Inline `[XF-<id>]` tagging of `ALREADY_COVERED` scenarios

**Blocker:** Deferred per item 004 scope in PR #211 — orthogonal to silent-error / robustness fixes.
**Unblock path:** separate spec — needs a renderer-level change in the qa-plan-orchestrator phase-5 output, not a fix in the audit pipeline.

## 3. Cross-cut bullet reconciliation after Phase 5b

**Blocker:** Deferred per item 005 OQ-6 in PR #211 — open design question on whether reconciliation should rewrite cross-cut bullets in place or append a delta block.
**Unblock path:** design session + ADR, then a dedicated PR.

---

**No autodev-discovered skips.** Every checklist row in issue #212 maps cleanly to one of the 5 IN items in [MASTER-SPEC.md](MASTER-SPEC.md).

# PROGRESS — parity-recall-fix

Legend: ⏳ pending · 🔄 in progress · ✅ done (with evidence) · ⚠️ soft fail (fix loop) · ⏭️ skipped by mode · ⛔ refused gate

| id  | spec | grill | plan | branch | impl | drift | PR | QA | verify | review | pr-review | fix | merge |
|-----|------|-------|------|--------|------|-------|----|----|--------|--------|-----------|-----|-------|
| 001 | ✅ | ✅ | ✅ | ✅ claude/parity-recall-fix-001 | ✅ e3d157a4 | ✅ | ✅ #326 | ⏭️ | 🔄 | ✅ | 🔄 | ⏳ | ⏳ |

<!-- 001 post-ship evidence: PR https://github.com/xuyin_mstr/qa-skills/pull/326 (items/001-ship.md) · review PASS-WITH-NITS from /ship steps 8+9, 3 rounds, 16 findings fixed/recorded (items/001-review.md, 255248a1) · drift PASS c3a426da -->

<!-- 001 evidence: spec items/001-spec.md (4415b7d3) · grill items/001-grill.md PASS (82b0b336+b678ca60, ADR 0019) · plan items/001-plan.md (58a0fb17, NUL-byte stripped by orchestrator) -->
| 002 | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏭️ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |
| 003 | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏭️ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |
| 004 | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏭️ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |
| 005 | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏭️ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |

QA column pre-filled ⏭️ for all rows: project type = non-web (MASTER-PLAN.md) → post-ship verifier
is /verify, never /qa.

## Run-level

| gate | status |
|------|--------|
| run-doc-sync | ⏳ |
| run-final-verify | ⏳ |
| close-out (feature-branch PR into main, opened not merged) | ⏳ |

## Notes

- 2026-07-13: run initialized. Feature branch `autodev/parity-recall-fix-feature` synthesized off
  `main` @ 8e71513b and pushed. Item order 001→005 locked from the source plan's Sequencing clause
  (dependency-scan dispatch superseded — see MASTER-PLAN.md).

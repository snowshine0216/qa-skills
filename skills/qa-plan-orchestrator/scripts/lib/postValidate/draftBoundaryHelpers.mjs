// Draft-boundary write helpers shared across postValidatePhase4b/4c/5a/5b/6,
// extracted out of runPhase.mjs (batch-8, postValidate domain seam).
import { writeFile } from 'node:fs/promises'
import { applyCapabilityPendingReviewNotice } from '../capability/capabilityPendingReviewNotice.mjs'
import { stripDeadFixtures } from '../qaPlanGrammar/stripDeadFixtures.mjs'

// Pure: adapt parseLintBaseline's { ok, regions } to the runValidations { ok, failures } shape.
export function toParseLintValidation(lint) {
  return { ok: lint.ok, failures: lint.ok ? [] : lint.regions.map((r) => `parse-lint: line ${r.line} expected ${r.expectedIndent}, got ${r.got}`), warnings: [] }
}

// Auto-strip dead-fixture rows before validation so the dead-fixture advisory
// can no longer recur across phase4b → phase6 review loops (BCIN-7624 regression).
// Rewrites the draft on disk and logs which fixtures were removed.
export async function autoStripDeadFixtures(draftPath, content, phaseId) {
  const { markdown, stripped } = stripDeadFixtures(content)
  if (stripped.length === 0) return content
  await writeFile(draftPath, markdown, 'utf8')
  console.log(`[${phaseId}] stripped ${stripped.length} dead fixture row(s): ${stripped.join(', ')}`)
  return markdown
}

// Item 5.5: apply the deterministic pending-review notice at a persisted-plan
// write boundary (phase 4b, 4c, 5a, 5b, 6 — finalization and refine apply the
// same renderer at their own write points). `task` is the phase's own
// state.task, already carrying the `capability_draft_pending_review` marker
// runPhase2_5.mjs/refine.mjs stamp — this reads it, never re-derives it. Only
// writes back to disk when injection actually changed the bytes, mirroring
// autoStripDeadFixtures' own write-only-if-changed shape. Exported so the
// write-only-if-changed contract stays directly testable without driving the
// full phase harness (this repo's established pattern for phase-internal I/O
// helpers — see stripDeadFixtures.mjs, unit-tested standalone, wired here
// via the thin unexported autoStripDeadFixtures).
export async function applyPendingReviewNoticeAtBoundary(draftPath, content, task, featureId) {
  const pendingReview = task?.capability_draft_pending_review ?? null
  const updated = applyCapabilityPendingReviewNotice(content, pendingReview, featureId)
  if (updated !== content) await writeFile(draftPath, updated, 'utf8')
  return updated
}

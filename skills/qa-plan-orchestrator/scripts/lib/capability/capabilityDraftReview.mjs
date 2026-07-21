// Step 6 (plan 2026-07-18): the FINAL-STAGE promote gate. A capability draft
// article is published `status: draft` and CONSUMED this run (no reviewed-gate
// on consumption — that keeps the flagship draft-and-consumed flow, ADR 0025
// §5). Promotion draft->reviewed, which makes FUTURE runs trust+reuse it, is a
// deliberate HUMAN gate that fires only at the very last stage (Phase 7
// finalize), after the QA plan is finalized. This module surfaces every draft
// article consumed this run + the receipts it was grounded on, and promotes
// ONLY on explicit operator confirmation. Never auto-promotes.
//
// The promote itself is capability-draft-admin.mjs's promoteCapabilityDraft
// (which consults capabilityMatrixGuard's isCapabilityMatrixEntry — Step 6 wires
// that in), so a non-capability or ineligible article can never be flipped.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { GROUNDING_TOOLS } from './capabilityDraftPersistHelpers.mjs'
import { promoteCapabilityDraft } from '../../capability-draft-admin.mjs'

// Pure: is the operator's explicit promote confirmation present. Default OFF —
// a finalize with no confirmation SURFACES the drafts but never promotes.
const PROMOTE_CONFIRM_VALUES = new Set(['1', 'true', 'yes', 'on', 'y'])
export function isPromoteConfirmed(env = {}) {
  const raw = env.FQPO_PROMOTE_CONSUMED_DRAFTS
  if (raw === undefined || raw === null) return false
  return PROMOTE_CONFIRM_VALUES.has(String(raw).trim().toLowerCase())
}

// I/O edge: the grounding receipt tokens the fetch manifest recorded for this
// feature — what the consumed draft was grounded ON. Read-only; returns [] when
// no manifest exists (a locally-restored draft, or a not-yet-fetched run).
export async function collectGroundingReceipts(runDir, featureId) {
  const manifestPath = join(runDir, 'context', `capability_fetch_manifest_${featureId}.json`)
  let manifest
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  } catch {
    return []
  }
  return (manifest?.attempts || [])
    .filter((a) => a.status === 'ok' && GROUNDING_TOOLS.has(a.tool) && a.attempt_id && a.artifact_id)
    .map((a) => `receipt:${a.attempt_id}#${a.artifact_id}`)
}

// I/O edge: the finalize hook. `pendingReview` is the run's consumed-draft
// marker ({slug, path}) — null when no capability draft was consumed. Deps
// (promote/log/env) are injectable so the mechanism is unit-tested without the
// full Phase-7 run (live firing needs the Phase-7 resume, out of scope here).
export async function finalizeConsumedDraftReview({
  pendingReview, featureId, runDir, knowledgeDir, mapDir, env = {},
  promote = promoteCapabilityDraft, log = console.log,
}) {
  if (!pendingReview || !pendingReview.slug) return { prompted: [], promoted: [], declined: [] }

  const receipts = await collectGroundingReceipts(runDir, featureId)
  const receiptText = receipts.length ? receipts.join(', ') : '(no fetch receipts — locally restored draft)'
  const slug = pendingReview.slug
  const path = pendingReview.path || `${slug}.md`

  log(
    `CAPABILITY_DRAFT_REVIEW_REQUIRED: feature ${featureId} consumed the draft capability article ${slug} ` +
    `(${path}), grounded on ${receiptText}. It stays status:draft — consumed this run, but NOT yet trusted for ` +
    'FUTURE runs. To promote (draft->reviewed) for future reuse, confirm explicitly: re-run finalize with ' +
    `FQPO_PROMOTE_CONSUMED_DRAFTS=1, or run \`node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs ` +
    `promote --feature ${featureId} --slug ${slug}\`. Declining keeps it a draft (still consumable).`,
  )

  if (!isPromoteConfirmed(env)) {
    return { prompted: [slug], promoted: [], declined: [slug] }
  }

  const result = await promote({ mapDir, knowledgeDir, featureId, slug })
  if (result?.ok) {
    log(`CAPABILITY_DRAFT_PROMOTED: ${slug} (feature ${featureId})${result.changed === false ? ' — already reviewed' : ''}`)
    return { prompted: [slug], promoted: [slug], declined: [] }
  }
  log(`CAPABILITY_DRAFT_PROMOTE_FAILED: ${result?.code ?? 'UNKNOWN'}: ${result?.detail ?? ''}`)
  return { prompted: [slug], promoted: [], declined: [slug] }
}

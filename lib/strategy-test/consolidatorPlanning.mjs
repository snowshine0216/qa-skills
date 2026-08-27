// lib/strategy-test/consolidatorPlanning.mjs
//
// Per-destination planning pulled out of consolidator.planConsolidation (#374 I7: that
// function was 109 lines against the plan's <=50-line bar, and consolidator.mjs was at the
// 200-line module bar). Behaviour is unchanged — these are the same steps in the same
// order, just named.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { evaluateFinding, fingerprint } from './findingPromotion.mjs'
import { forcePromotionClass } from './forcePromotion.mjs'
import { resolveDestinationPath } from './runnerPaths.mjs'
import { updateRelatedInContent } from './relatedLinks.mjs'

// Pure: collapse findings that normalize to the same fingerprint within one destination.
// First occurrence wins; the rest are reported, never silently vanished.
function dedupeWithinDestination(findings) {
  return findings.reduce((acc, f) => {
    const fp = fingerprint(f)
    return acc.seen.has(fp)
      ? { ...acc, dropped: [...acc.dropped, f] }
      : { seen: new Set([...acc.seen, fp]), kept: [...acc.kept, f], dropped: acc.dropped }
  }, { seen: new Set(), kept: [], dropped: [] })
}

function shouldRenderForcePromotion({ finding, runId, destinationContent, promotionClass }) {
  if (promotionClass === null) return true
  const workingTreeDecision = evaluateFinding({ finding, runId, destinationContent })
  return workingTreeDecision.reason !== 'not_non_obvious'
}

// Pure: split one destination's group into what may be written and the skip records that
// explain everything else. Duplicate collapses are reported before gate rejections, which
// is the order the pre-extraction loop produced and the order sync_report readers expect.
export function planDestinationGroup(group, {
  runId, destinationContent, headDestinationContent = null, fragment,
}) {
  const destination = resolveDestinationPath(fragment)
  const { kept, dropped } = dedupeWithinDestination(group)
  const skipped = dropped.map((d) => ({
    destination, reason: 'collapsed_duplicate', finding_fingerprint: fingerprint(d),
  }))
  const skippedFindings = dropped.map((d) => ({
    finding_id: d.finding_id, reason: 'collapsed_duplicate',
  }))
  return kept.reduce((plan, finding) => {
    const promotionClass = finding.promoted_at ? null : forcePromotionClass(finding)
    const nonObviousContent = promotionClass ? headDestinationContent : destinationContent
    const result = evaluateFinding({ finding, runId, destinationContent: nonObviousContent })
    if (result.promotable) {
      return {
        ...plan,
        promotable: [...plan.promotable, {
          finding,
          forcePromotionClass: promotionClass,
          render: shouldRenderForcePromotion({
            finding, runId, destinationContent, promotionClass,
          }),
        }],
      }
    }
    return {
      ...plan,
      skipped: [...plan.skipped, { destination, reason: result.reason }],
      skippedFindings: [
        ...plan.skippedFindings,
        { finding_id: finding.finding_id, reason: result.reason },
      ],
    }
  }, { promotable: [], skipped, skippedFindings })
}

// I/O: the parent README's "Related" list with a link to a newly created child doc, or
// null when the link is already there. `pending` carries edits from earlier iterations so
// two children created under one parent in the same run both get linked.
export async function planParentLink(repoRoot, fragment, pending) {
  const parts = fragment.split('/')
  const parentPath = resolveDestinationPath(`${parts.slice(0, -1).join('/')}/README.md`)
  const baseContent = pending.has(parentPath)
    ? pending.get(parentPath)
    : await readFile(join(repoRoot, parentPath), 'utf8')
  const updatedParent = updateRelatedInContent(baseContent, [`./${parts[parts.length - 1]}`])
  return updatedParent === baseContent ? null : { parentPath, updatedParent }
}

// Upsert the parent-link write by path: a parent already queued for this run is REPLACED
// rather than queued twice, so the last content wins and `promoted` reports it once.
export function applyParentLink(writes, promoted, { parentPath, updatedParent }) {
  const existingIdx = writes.findIndex((w) => w.path === parentPath)
  if (existingIdx >= 0) {
    return {
      writes: writes.map((write, index) => index === existingIdx
        ? { path: parentPath, content: updatedParent, action: 'updated' }
        : write),
      promoted: [...promoted],
    }
  }
  return {
    writes: [...writes, { path: parentPath, content: updatedParent, action: 'updated' }],
    promoted: [...promoted, { destination: parentPath, action: 'updated' }],
  }
}

import { enumeratePlannerCandidates, selectHistoricalPlannerPlan } from './planner.mjs'
import { fetchPortalPlan, parseViewPlanLink } from './portal.mjs'
import { discoverHistoricalFolder } from './confluence.mjs'
import { convertXMindEvidence } from './xmind.mjs'
import { createSourceIdentity } from './identity.mjs'
import { completeStatus, truncatedStatus, unavailableStatus } from './completeness.mjs'
import { mergePlannerFold, plannerBudget, remainingPlannerLimits } from './schema.mjs'
import { planHref } from './complaint.mjs'
import {
  captureHistoricalPageBody, extractHistoricalAssertions, historicalPageRecord,
} from './historicalContent.mjs'
import { buildHistoricalSource, notAttemptedHistoricalSource } from './historicalSource.mjs'

function skippedAdapter({ kind, origin, id, sourceKind, sourceKey, reason, nextAction, now }) {
  const historical = notAttemptedHistoricalSource({
    kind, origin, id, sourceKind, sourceKey, reason, nextAction, now,
  })
  return {
    sources: [{ identity: historical.identity, completeness: { status: 'unknown', reason }, sourceKind }],
    historical: [historical],
  }
}

async function readPortal(complaint, deps, now) {
  const links = complaint.planLinks ?? []
  if (links.length > 0 && !deps.fetch) {
    return { items: [], ...skippedAdapter({
      kind: 'portal', origin: 'portal', id: complaint.sourceId ?? 'portal',
      sourceKind: complaint.sourceKind ?? null, sourceKey: complaint.sourceId ?? null,
      reason: 'adapter-unavailable', nextAction: 'supply-portal-adapter', now,
    }) }
  }
  if (!deps.fetch) return { sources: [], items: [], historical: [] }
  const allowedOrigins = deps.config?.portal?.allowedOrigins ?? []
  const items = []
  const sources = []
  const historical = []
  for (const link of links) {
    const parsed = parseViewPlanLink(planHref(link))
    if (!parsed) continue
    try {
      const result = await fetchPortalPlan({
        ...parsed, fetch: deps.fetch, allowedOrigins, now, mtime: complaint.portalMtime ?? null,
      })
      const extracted = extractHistoricalAssertions({
        format: 'markdown', text: result.text, digest: result.identity.digest, planIdentity: result.identity,
      })
      const content = {
        format: 'markdown', text: result.text, digest: result.identity.digest,
        byteLength: Buffer.byteLength(String(result.text ?? ''), 'utf8'),
        extractionStatus: extracted.extractionStatus, assertions: extracted.assertions,
      }
      const source = { ...result, sourceKind: complaint.sourceKind ?? null, content }
      items.push(source)
      sources.push(source)
      historical.push(buildHistoricalSource({
        identity: result.identity, sourceKind: complaint.sourceKind ?? null, sourceKey: parsed.key,
        receiptIds: [], acquisitionStatus: 'captured', reason: null, nextAction: null, content,
        provenance: {
          pageCreatedAt: null, versionAvailableAt: result.identity.availableAt,
          versionEvidenceIds: [], commentId: link?.provenance?.commentId ?? null,
          locator: link?.provenance?.locator ?? null,
        },
        scope: {
          inspectedLocators: [parsed.key], skippedLocators: [], listingRows: 0, contentReads: 1,
          pageCount: 1, requestCount: 1, continuation: null, complete: true,
        },
      }))
    } catch (error) {
      sources.push({
        identity: createSourceIdentity({
          kind: 'jira-link', origin: parsed.origin, id: parsed.key, retrievedAt: now,
        }),
        completeness: unavailableStatus({ reason: error.message }),
        sourceKind: complaint.sourceKind ?? null,
      })
    }
  }
  return { sources, items, historical }
}

function foldedPlannerCompleteness(rows) {
  const unknown = rows.find((row) => row?.status === 'unknown')
  if (unknown) return unknown
  return rows.some((row) => row?.status === 'truncated')
    ? truncatedStatus({ capReason: 'client-row-cap', reason: 'planner-content-cap', serverHasMore: true })
    : completeStatus('planner-enumerated')
}

async function readPlanner(keys, cutoffAt, deps, now, limits) {
  if (!deps.plannerRoot) {
    return { sources: [], candidates: [], selection: null, scope: null, completeness: null }
  }
  const budget = plannerBudget(limits)
  const seed = {
    candidates: [], listingRows: 0, contentReads: 0, runReads: 0,
    inspectedLocators: [], skippedLocators: [], completenesses: [],
  }
  const acc = await keys.reduce(async (previous, featureKey) => {
    const current = await previous
    const next = await enumeratePlannerCandidates({
      plannerRoot: deps.plannerRoot, featureKey,
      listPlannerRuns: deps.listPlannerRuns, readFile: deps.readFile, now,
      limits: remainingPlannerLimits(budget, current),
    })
    return mergePlannerFold(current, next)
  }, Promise.resolve(seed))
  const completeness = foldedPlannerCompleteness(acc.completenesses)
  const scope = {
    inspectedLocators: acc.inspectedLocators, skippedLocators: acc.skippedLocators,
    listingRows: acc.listingRows, contentReads: acc.contentReads, runReads: acc.runReads,
    pageCount: 0, requestCount: 0,
    continuation: acc.skippedLocators.length > 0 ? { skippedLocators: acc.skippedLocators } : null,
    complete: completeness.status === 'complete',
  }
  return {
    sources: acc.candidates, candidates: acc.candidates, completeness, scope,
    selection: acc.candidates.length === 0
      ? null
      : selectHistoricalPlannerPlan({ candidates: acc.candidates, cutoffAt }),
  }
}

async function readConfluence(complaint, deps, limits, now, cutoffAt) {
  const spec = complaint.confluence
  if (spec?.indexPageId && spec?.targetFolder && !deps.listChildren) {
    return { pages: [], truncated: null, exhausted: null, ...skippedAdapter({
      kind: 'confluence', origin: 'confluence', id: spec.indexPageId,
      sourceKind: complaint.sourceKind ?? null, sourceKey: complaint.sourceId ?? null,
      reason: 'adapter-unavailable', nextAction: 'supply-confluence-adapter', now,
    }) }
  }
  if (!deps.listChildren || !spec?.indexPageId || !spec?.targetFolder) {
    return { sources: [], pages: [], truncated: null, exhausted: null, historical: [] }
  }
  const result = await discoverHistoricalFolder({
    listChildren: deps.listChildren, indexPageId: spec.indexPageId, targetFolder: spec.targetFolder,
    budget: { maxFolders: limits.maxFolders, maxPages: limits.maxPages, maxRequests: limits.maxRequests },
  })
  const truncated = result.completeness.status === 'truncated' ? result.completeness : null
  const exhausted = result.status === 'exhausted' ? result : null
  const pages = result.pages ?? []
  if (pages.length === 0) {
    return {
      sources: [{
        identity: createSourceIdentity({
          kind: 'confluence', origin: 'confluence', id: spec.indexPageId, retrievedAt: now,
        }),
        completeness: result.completeness, sourceKind: complaint.sourceKind ?? null,
      }],
      pages, truncated, exhausted, historical: [],
    }
  }
  const sources = []
  const historical = []
  for (const page of pages) {
    const body = deps.getPageVersionContent
      ? await captureHistoricalPageBody({ page, deps, cutoffAt })
      : {
        status: 'not-attempted', reason: 'adapter-unavailable', body: null,
        availableAt: null, pageCreatedAt: page.createdAt ?? null, resolvedVersion: null,
      }
    const row = historicalPageRecord({ page, result, complaint, now, body })
    sources.push(row.source)
    historical.push(row.historical)
  }
  return { sources, pages, truncated, exhausted, historical }
}

async function readXMind(complaint, deps, now) {
  if (!deps.convertXMind || !complaint.xmind) return { sources: [], result: null, failed: false }
  const result = await convertXMindEvidence({
    convertXMind: deps.convertXMind, inputPath: complaint.xmind.inputPath,
    attachment: complaint.xmind.attachment, pageBody: complaint.xmind.pageBody ?? '', now,
  })
  return { sources: [result], result, failed: result.evidenceStatus === 'unknown' }
}

export async function collectSources({ complaint, cutoffAt, deps, limits, now, keys, expansion }) {
  const portal = await readPortal(complaint, deps, now)
  const planner = await readPlanner(keys, cutoffAt, deps, now, limits)
  const confluence = await readConfluence(complaint, deps, limits, now, cutoffAt)
  const xmind = await readXMind(complaint, deps, now)
  return {
    sources: [...portal.sources, ...planner.sources, ...confluence.sources, ...xmind.sources],
    historicalSources: [...(portal.historical ?? []), ...(confluence.historical ?? [])],
    portal: portal.items, planner: planner.candidates, plannerSelection: planner.selection,
    plannerScope: planner.scope ?? null, plannerCompleteness: planner.completeness ?? null,
    confluence: confluence.pages, xmind: xmind.result, truncated: confluence.truncated,
    exhausted: confluence.exhausted, failedEvidence: xmind.failed, expansion,
  }
}

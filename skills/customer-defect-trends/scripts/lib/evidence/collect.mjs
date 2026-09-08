import { selectHistoricalPlannerPlan, enumeratePlannerCandidates } from './planner.mjs'
import { fetchPortalPlan, parseViewPlanLink } from './portal.mjs'
import { discoverHistoricalFolder } from './confluence.mjs'
import { convertXMindEvidence } from './xmind.mjs'
import { createSourceIdentity } from './identity.mjs'
import { unavailableStatus } from './completeness.mjs'

async function readPortal(complaint, deps, now) {
  if (!deps.fetch) return { sources: [], items: [] }
  const allowedOrigins = deps.config?.portal?.allowedOrigins ?? []
  const items = []
  const sources = []
  for (const link of complaint.planLinks ?? []) {
    const parsed = parseViewPlanLink(link)
    if (!parsed) continue
    try {
      const result = await fetchPortalPlan({
        ...parsed,
        fetch: deps.fetch,
        allowedOrigins,
        now,
        mtime: complaint.portalMtime ?? null,
      })
      items.push(result)
      sources.push(result)
    } catch (error) {
      sources.push({
        identity: createSourceIdentity({
          kind: 'jira-link', origin: parsed.origin, id: parsed.key, retrievedAt: now,
        }),
        completeness: unavailableStatus({ reason: error.message }),
      })
    }
  }
  return { sources, items }
}

async function readPlanner(keys, cutoffAt, deps, now) {
  if (!deps.plannerRoot) return { sources: [], candidates: [], selection: null }
  const candidates = []
  for (const featureKey of keys) {
    const enumerated = await enumeratePlannerCandidates({
      plannerRoot: deps.plannerRoot,
      featureKey,
      listPlannerRuns: deps.listPlannerRuns,
      readFile: deps.readFile,
      now,
    })
    candidates.push(...enumerated.candidates)
  }
  return {
    sources: candidates,
    candidates,
    selection: candidates.length === 0
      ? null
      : selectHistoricalPlannerPlan({ candidates, cutoffAt }),
  }
}

function confluenceIdentity(page, now) {
  return createSourceIdentity({
    kind: 'confluence',
    origin: 'confluence',
    id: page.id,
    version: page.version ?? null,
    retrievedAt: now,
    availableAt: page.createdAt ?? page.availableAt ?? null,
  })
}

async function readConfluence(complaint, deps, limits, now) {
  const spec = complaint.confluence
  if (!deps.listChildren || !spec?.indexPageId || !spec?.targetFolder) {
    return { sources: [], pages: [], truncated: null, exhausted: null }
  }
  const result = await discoverHistoricalFolder({
    listChildren: deps.listChildren,
    indexPageId: spec.indexPageId,
    targetFolder: spec.targetFolder,
    budget: { maxFolders: limits.maxFolders },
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
        completeness: result.completeness,
      }],
      pages,
      truncated,
      exhausted,
    }
  }
  return {
    sources: pages.map((page) => ({
      identity: confluenceIdentity(page, now),
      completeness: result.completeness,
    })),
    pages,
    truncated,
    exhausted,
  }
}

async function readXMind(complaint, deps, now) {
  if (!deps.convertXMind || !complaint.xmind) {
    return { sources: [], result: null, failed: false }
  }
  const result = await convertXMindEvidence({
    convertXMind: deps.convertXMind,
    inputPath: complaint.xmind.inputPath,
    attachment: complaint.xmind.attachment,
    pageBody: complaint.xmind.pageBody ?? '',
    now,
  })
  return {
    sources: [result],
    result,
    failed: result.evidenceStatus === 'unknown',
  }
}

export async function collectSources({ complaint, cutoffAt, deps, limits, now, keys, expansion }) {
  const portal = await readPortal(complaint, deps, now)
  const planner = await readPlanner(keys, cutoffAt, deps, now)
  const confluence = await readConfluence(complaint, deps, limits, now)
  const xmind = await readXMind(complaint, deps, now)
  return {
    sources: [...portal.sources, ...planner.sources, ...confluence.sources, ...xmind.sources],
    portal: portal.items,
    planner: planner.candidates,
    plannerSelection: planner.selection,
    confluence: confluence.pages,
    xmind: xmind.result,
    truncated: confluence.truncated,
    exhausted: confluence.exhausted,
    failedEvidence: xmind.failed,
    expansion,
  }
}

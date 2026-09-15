import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { extractPrsFromComments } from '../analytics/prDiscovery.mjs'
import { acquisitionPublishNodes, buildComplaintContext } from '../evidence/complaint.mjs'
import { collectAcquisitionReceipts } from '../evidence/acquisitionReceipt.mjs'
import { buildCasePacket } from '../investigation/casePacket.mjs'
import { prIdentityFromCapturedUrl, pullRequestEvidenceFromCaptured } from '../investigation/codeEvidence.mjs'
import { listLineage } from '../introduction/lineage.mjs'
import { readCurrentLineageEdge } from '../introduction/history.mjs'
import { readRecord } from '../record/persist.mjs'
import { publishCasePacket } from '../refresh/caseEvidence.mjs'
import { snapshotDir } from '../refresh/store.mjs'
import { captureDeclaredSources, createCaseAcquisitionSources } from './caseAcquisitionSources.mjs'
import {
  buildCaseAcquisitionManifest, createRequestBudget, loadCaseAcquisitionBudget,
  preloadSourceCache, sourceCacheKey, sourceIndexEntries, writeSourceIndex,
} from './caseAcquisitionBudget.mjs'
import { resolveTrendsOutputRoot } from './outputRoot.mjs'
import { runHistoricalCaseEvidenceAcquisition } from './historicalAcquisitionSources.mjs'

const JIRA_KEY = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/
const listed = (value) => (Array.isArray(value) ? value : [])
const isoOf = (now) => new Date(now()).toISOString()
const acquisitionRoot = (outputRoot, runId) => join(outputRoot, 'runs', runId, 'evidence-acquisition')

async function lineageForKeys(outputRoot, keys) {
  const listedRows = (await listLineage(outputRoot)).filter((row) => keys.includes(row.key))
  const missing = keys.filter((key) => !listedRows.some((row) => row.key === key))
  const extra = await Promise.all(missing.map(async (key) => {
    const edge = await readCurrentLineageEdge(outputRoot, key)
    return edge == null ? null : { key, source: edge.source, decision: edge.decision }
  }))
  return [...listedRows, ...extra.filter(Boolean)]
}

function dependents(rows, identity) {
  return rows.filter((row) => row.key === identity || row.source?.id === identity).map((row) => row.key)
}
function commentsView(cache, key) {
  const row = cache.get(sourceCacheKey('jira-comments', key))
  const items = row?.comments ?? row?.walked?.comments ?? []
  return {
    items, complete: row?.complete === true || row?.walked?.complete === true,
    truncated: row?.complete === false || row?.walked?.complete === false,
    pageCount: row?.pageCount ?? row?.walked?.pageCount ?? (items.length > 0 ? 1 : 0),
    total: row?.walked?.total ?? items.length,
  }
}

function limitsOf(budget) {
  return {
    requestCeiling: budget.requestCeiling, elapsedMs: budget.elapsedMs, retryCeiling: budget.retryCeiling,
    pageSize: budget.commentPageSize, pageCeiling: budget.commentPageCeiling,
    jiraCeiling: budget.jiraCeiling, githubCeiling: budget.githubCeiling,
    searchPageCeiling: budget.searchPageCeiling, filePageCeiling: budget.filePageCeiling,
  }
}

function searchIncomplete(receipts, key) {
  return receipts.some((row) => row.sourceKind === 'github-search'
    && listed(row.dependentCaseKeys).includes(key)
    && (row.truncated === true || row.serverHasMore === true || row.scope?.complete === false))
}

function locatorsFrom(row) {
  return [row?.meta?.url, row?.url, row?.html_url, row?.issue?.html_url, row?.issue?.url,
    ...listed(row?.items).flatMap((item) => [item?.html_url, item?.url])]
}

function firstPr(values) {
  for (const value of values) {
    const identity = prIdentityFromCapturedUrl(value)
    if (identity) return identity
  }
  return null
}

function capturedPrsForCase({ cache, key, lineage }) {
  const sourceId = lineage?.source?.id
  const commentUrls = extractPrsFromComments([
    ...commentsView(cache, key).items,
    ...(JIRA_KEY.test(sourceId ?? '') ? commentsView(cache, sourceId).items : []),
  ]).map((pr) => pr.url)
  const searchIds = [key, sourceId].filter((id) => JIRA_KEY.test(id ?? ''))
  const searchUrls = searchIds.flatMap((id) => locatorsFrom(cache.get(sourceCacheKey('github-search', id))))
  const found = [...commentUrls, ...searchUrls].map(prIdentityFromCapturedUrl).filter(Boolean)
  return found.reduce((rows, identity) => {
    const cacheKey = `${identity.owner}/${identity.repo}#${identity.number}`
    if (rows.some((row) => `${row.owner}/${row.repo}#${row.number}` === cacheKey)) return rows
    const meta = firstPr(locatorsFrom(cache.get(sourceCacheKey('github-pr', cacheKey))))
    const chosen = identity.url.startsWith('https://github.com/') ? identity : (meta ?? identity)
    return [...rows, chosen]
  }, [])
}

async function publishCases({ input, keys, lineageRows, cache, receipts, snapshotRoot, outputRoot }) {
  const publishFn = input.publishPacket ?? publishCasePacket
  const cases = {}
  for (const key of keys) {
    const issue = cache.get(sourceCacheKey('jira-issue', key))?.issue
    const record = await readRecord(snapshotRoot, key)
    const lineage = lineageRows.find((row) => row.key === key)
    const sourceIssue = cache.get(sourceCacheKey('jira-issue', lineage?.source?.id))
    const prs = capturedPrsForCase({ cache, key, lineage })
    const complaint = buildComplaintContext({
      record, issue, comments: commentsView(cache, key), lineage,
      sourceRefs: {
        sourceDigest: sourceIssue?.capture?.contentDigest
          ?? cache.get(sourceCacheKey('jira-issue', key))?.capture?.contentDigest,
        configuration: issue?.fields?.configuration, surface: issue?.fields?.surface, prs,
      },
    })
    const prEvidence = pullRequestEvidenceFromCaptured(prs)
    const packet = buildCasePacket({
      caseKey: key, context: input.expectedContext, availability: 'captured',
      complaint: {
        summary: issue?.fields?.summary ?? complaint.behaviorContract?.observed ?? key,
        reportBuild: complaint.reportBuild, behaviorContract: complaint.behaviorContract,
      },
      source: complaint.sourceKind == null ? null : {
        kind: complaint.sourceKind, id: complaint.sourceId, release: complaint.sourceRelease,
        decisionState: lineage?.decision ?? 'accepted',
      },
      nodes: acquisitionPublishNodes({
        sourceKind: complaint.sourceKind, prEvidenceIds: prEvidence.map((row) => row.id),
        searchIncomplete: searchIncomplete(receipts, key),
      }),
      evidence: [
        ...receipts.map((row) => ({ id: row.receiptId, kind: row.sourceKind })),
        ...prEvidence,
      ],
      acquisitionReceiptIds: receipts.map((row) => row.receiptId),
    })
    const published = await publishFn({ outputRoot, packet, expectedContext: input.expectedContext })
    cases[key] = {
      complaint, packet: published?.packet ?? packet, pointer: published?.pointer ?? null, error: published?.error,
    }
  }
  return cases
}

export async function runCaseEvidenceAcquisition(input = {}) {
  const now = input.now ?? Date.now
  const startedAt = isoOf(now)
  const budget = await loadCaseAcquisitionBudget(input)
  if (budget.mode === 'historical-tests') {
    return runHistoricalCaseEvidenceAcquisition({ ...input, budget })
  }
  const keys = listed(input.keys).filter((key) => budget.pilotKeys.includes(key))
  const outputRoot = input.outputRoot
  const runId = input.runId ?? `acq-${now()}`
  const root = acquisitionRoot(outputRoot, runId)
  const lineageRows = await lineageForKeys(outputRoot, keys)
  const sourceKeys = [...new Set(lineageRows.map((row) => row.source?.id).filter((id) => JIRA_KEY.test(id ?? '')))]
    .slice(0, budget.maxSourceIssues)
  const repositories = input.adapters?.sourceManifest ? [input.adapters.sourceManifest] : listed(budget.repositories)
  const manifest = buildCaseAcquisitionManifest({
    runId, keys, budget, expectedContext: input.expectedContext ?? null, repositories, sourceKeys, startedAt,
  })
  await writeJsonAtomic(join(root, 'manifest.json'), manifest)
  if (input.publish !== true) return { manifest, mode: 'dry-run', receipts: [], cases: {}, globalCurrentWritten: false }
  const requestBudget = createRequestBudget({ limits: budget, now })
  const sources = createCaseAcquisitionSources({
    adapter: input.adapters.jira, config: input.adapters.jiraConfig ?? {},
    requestBudget, githubExec: input.adapters.githubExec, sourceManifest: input.adapters.sourceManifest,
    sourceCapture: { record() {} },
  })
  const cache = input.resume ? await preloadSourceCache(root) : new Map()
  const captured = await captureDeclaredSources({
    sources, cache, root, issueKeys: [...new Set([...keys, ...sourceKeys])], sourceKeys, budget,
    sourceManifest: input.adapters.sourceManifest,
  })
  await writeSourceIndex(root, sourceIndexEntries(captured.cache, (identity) => dependents(lineageRows, identity)))
  const receipts = collectAcquisitionReceipts({
    keys, sourceKeys, cache: captured.cache, searches: captured.searches, lineageRows,
    limits: limitsOf(budget), clock: { startedAt, finishedAt: isoOf(now) },
    owner: input.adapters.sourceManifest?.owner, repo: input.adapters.sourceManifest?.repo,
  })
  const cases = await publishCases({
    input, keys, lineageRows, cache: captured.cache, receipts,
    snapshotRoot: snapshotDir(outputRoot, input.expectedContext?.snapshotId), outputRoot,
  })
  return { receipts, cases, globalCurrentWritten: false }
}

export async function dispatchAcquireCaseEvidence(args, io, _argv, runtime = {}) {
  if (!args.keys || !args.budgetFile) {
    io.stderr('acquire-case-evidence requires --keys and --budget-file\n')
    return 2
  }
  const result = await runCaseEvidenceAcquisition({
    keys: String(args.keys).split(',').map((row) => row.trim()).filter(Boolean),
    outputRoot: resolveTrendsOutputRoot({ outputDir: args.outputDir }),
    budgetFile: args.budgetFile, publish: args.publish === true, resume: args.resume === true,
    runId: runtime.runId, now: runtime.now, adapters: runtime.adapters ?? {},
    expectedContext: runtime.expectedContext, publishPacket: runtime.publishPacket,
  })
  io.stdout(`${JSON.stringify(result)}\n`)
  return result.error ? 1 : 0
}

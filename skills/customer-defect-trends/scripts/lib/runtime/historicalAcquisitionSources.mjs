import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { listChildren as listConfluenceChildren, listAttachments } from '../../../../../lib/confluence/read-client.mjs'
import { getPageVersionContent, listPageVersions } from '../../../../../lib/confluence/version-content.mjs'
import { convertXMindToMarkdown } from '../../../../../lib/xmind/convert.mjs'
import { canonicalJson } from '../classification/digest.mjs'
import { sha256Hex } from '../evidence/identity.mjs'
import { lookupHistoricalEvidence } from '../evidence/lookup.mjs'
import { projectExecutionSearch } from '../evidence/sanitize.mjs'
import { buildCoverageCells } from '../evidence/coverageCells.mjs'
import { projectLaterEvidence } from '../evidence/laterEvidence.mjs'
import { defaultListPlannerRuns } from '../evidence/planner.mjs'
import { buildCasePacket } from '../investigation/casePacket.mjs'
import { createHistoricalAcquisitionBudget } from './historicalAcquisitionBudget.mjs'
import {
  buildHistoricalManifest, resolveHistoricalRuntime, validateHistoricalAcquisitionConfig,
} from './historicalAcquisitionConfig.mjs'
import { loadHistoricalComplaintInputs } from './historicalComplaintInputs.mjs'
import { listHistoricalExecutions } from './historicalExecutions.mjs'
import { persistHistoricalFamilyReceipts } from './historicalFamilyReceipts.mjs'
import { publishCaseTestEvidence } from './publishCaseTests.mjs'

const listed = (value) => (Array.isArray(value) ? value : [])

async function fixturePageVersion(origin, fetchImpl, { pageId, version }) {
  const url = `${origin}/wiki/api/v2/pages/${pageId}?version=${version}&body-format=storage`
  const response = await fetchImpl(url)
  const payload = await response.json()
  const text = payload?.body?.storage?.value ?? null
  return {
    status: 'captured', reason: null, requestedVersion: version,
    resolvedVersion: payload?.version?.number ?? version,
    pageCreatedAt: payload?.createdAt ?? null,
    versionAvailableAt: payload?.version?.createdAt ?? null,
    body: text == null ? null : {
      format: 'confluence-storage', text, digest: sha256Hex(text),
      byteLength: Buffer.byteLength(text, 'utf8'),
    },
  }
}

async function fixturePageVersions(origin, fetchImpl, { pageId }) {
  const response = await fetchImpl(`${origin}/wiki/api/v2/pages/${pageId}/versions`)
  const payload = await response.json()
  return { versions: listed(payload.results), status: 'captured' }
}

function lookupLimits(budget) {
  return {
    maxKeys: budget.localLimits.maxSourceKeys, maxRuns: budget.localLimits.maxRuns,
    maxFolders: budget.localLimits.maxFolders,
  }
}

export function createHistoricalAcquisitionSources({ budget, requestBudget }) {
  const runtime = resolveHistoricalRuntime({ budget })
  const fetchImpl = requestBudget.wrapFetch(globalThis.fetch)
  const origin = budget.historical.confluence.allowedOrigin
  const fixture = budget.historical.runtimeMode === 'fixture'
  const config = runtime.confluenceConfig
  return {
    fetch: fetchImpl,
    config: { portal: budget.historical.portal },
    plannerRoot: budget.historical.roots.plannerRoot,
    listPlannerRuns: defaultListPlannerRuns, readFile,
    listChildren: ({ pageId, start }) => listConfluenceChildren({
      config, pageId, start, fetchImpl,
    }),
    listAttachments: ({ pageId, start }) => listAttachments({ config, pageId, start, fetchImpl }),
    listPageVersions: fixture
      ? (input) => fixturePageVersions(origin, fetchImpl, input)
      : (input) => listPageVersions({ config, ...input, fetchImpl }),
    getPageVersionContent: fixture
      ? (input) => fixturePageVersion(origin, fetchImpl, input)
      : (input) => getPageVersionContent({ config, ...input, fetchImpl }),
    convertXMind: (input) => convertXMindToMarkdown({
      ...input, limits: budget.xmindLimits, timeoutMs: budget.xmindLimits.timeoutMs,
    }),
    listExecutions: (input = {}) => listHistoricalExecutions({ budget, requestBudget, ...input }),
  }
}

function testEvidenceOf(row, lookup) {
  const attempts = listed(lookup.executed?.attempts)
  const executionSearch = projectExecutionSearch(lookup.executionSearch)
  const built = buildCoverageCells({
    caseKey: row.caseKey, requirementInventory: row.requirementInventory,
    attempts, plans: [], assertions: [], cutoffAt: lookup.cutoffAt,
    acquisitionReceiptIds: [], executionSearch,
  })
  return {
    schemaVersion: 'customer-defect-trends-test-evidence/v1',
    requirementInventory: row.requirementInventory, plans: [],
    assertions: built.assertions, attempts: built.attempts,
    laterEvidence: projectLaterEvidence(listed(lookup.laterEvidence), {
      sourceId: row.complaint?.featureKey ?? row.complaint?.sourceId ?? null,
    }),
    discoveredAttempts: listed(lookup.discoveredAttempts ?? attempts),
    cells: built.cells, cutoffAt: lookup.cutoffAt, caseKey: row.caseKey,
    sourceRelease: row.source?.release ?? null, acquisitionReceiptIds: [],
    executionSearch,
  }
}

async function replayIndexes(replay) {
  for (const row of replay.sourceIndexes ?? []) {
    const bytes = await readFile(row.path)
    if (sha256Hex(bytes) !== row.digest) throw new Error('source-index digest mismatch')
  }
}

function packetFromLookup(row, lookup, budget) {
  const testEvidence = testEvidenceOf(row, lookup)
  return {
    lookup, sourceIdentity: row.sourceIdentity,
    packet: buildCasePacket({
      caseKey: row.caseKey, context: budget.historical.expectedContext, availability: 'captured',
      complaint: {
        summary: row.summary, reportBuild: row.reportBuild,
        behaviorContract: row.complaint.behaviorContract,
      },
      source: row.source == null ? null : { ...row.source, decisionState: 'accepted' },
      testEvidence,
      evidenceRevisionRefs: {
        lookupDigest: sha256Hex(canonicalJson(lookup)),
        requirementDigest: sha256Hex(canonicalJson(row.requirementInventory)),
        attemptDigest: sha256Hex(canonicalJson(testEvidence.attempts)),
        cellDigest: sha256Hex(canonicalJson(testEvidence.cells)),
        sourceRelease: row.source?.release ?? null,
        sourceBundleVersion: budget.historical.publication.sourceBundles[0]?.version ?? null,
      },
    }),
  }
}

async function prepareHistoricalCases({ complaints, budget, deps }) {
  const prepared = []
  for (const row of complaints) {
    const lookup = await lookupHistoricalEvidence({
      complaint: row.complaint, cutoffAt: row.cutoffAt, deps, budget: lookupLimits(budget),
    })
    prepared.push(packetFromLookup(row, lookup, budget))
  }
  return prepared
}

export async function runHistoricalCaseEvidenceAcquisition(input = {}) {
  const budget = input.budget
  const sourceManifest = JSON.parse(await readFile(budget.historical.sourceManifestPath, 'utf8'))
  validateHistoricalAcquisitionConfig({ budget, sourceManifest })
  const keys = listed(input.keys).filter((key) => budget.pilotKeys.includes(key))
  const runId = input.runId ?? budget.historical.runId
  const root = join(input.outputRoot, 'runs', runId, 'evidence-acquisition')
  const manifest = buildHistoricalManifest({ budget, sourceManifest, runId, keys })
  await writeJsonAtomic(join(root, 'manifest.json'), manifest)
  if (input.publish !== true) {
    return { manifest, mode: 'dry-run', receipts: [], cases: {}, globalCurrentWritten: false }
  }
  await replayIndexes(budget.historical.replay)
  const requestBudget = createHistoricalAcquisitionBudget({ limits: budget })
  const deps = createHistoricalAcquisitionSources({ budget, requestBudget })
  const complaints = await loadHistoricalComplaintInputs({
    sourceManifest, keys, outputRoot: input.outputRoot,
    snapshotId: budget.historical.expectedContext?.snapshotId,
  })
  const prepared = await prepareHistoricalCases({ complaints, budget, deps })
  await persistHistoricalFamilyReceipts({
    captureRoot: budget.historical.roots.captureRoot, sourceManifest, prepared, keys,
  })
  const published = await publishCaseTestEvidence({
    outputRoot: input.outputRoot, prepared,
    expectedContext: budget.historical.expectedContext,
    release: budget.historical.publication.sourceBundles[0]?.release,
    retainedVersion: budget.historical.publication.sourceBundles[0]?.version,
  })
  const cases = Object.fromEntries(published.cases.map((row) => [row.packet.caseKey, {
    packet: row.packet, pointer: row.pointer,
  }]))
  return {
    error: published.error, receipt: published.receipt, cases,
    globalCurrentWritten: false, manifest,
  }
}

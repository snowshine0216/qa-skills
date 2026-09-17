import { readFile as defaultReadFile } from 'node:fs/promises'
import { join } from 'node:path'
import { listRuns } from '../../../../../lib/run-trace/runRegistry.mjs'
import { selectApplicableVersion } from './applicability.mjs'
import { completeStatus, truncatedStatus, unknownStatus } from './completeness.mjs'
import { isoNow, nonempty, plannerIdentity, sha256Hex, sourceIdentityEquals } from './identity.mjs'
import { plannerBudget } from './schema.mjs'

const PLAN_FILE = 'qa_plan_final.md'
const EMPTY_ACC = {
  candidates: [], inspectedLocators: [], skippedLocators: [],
  contentReads: 0, runReads: 0, unreadable: false,
}

export function defaultListPlannerRuns({ runsRoot }) {
  return listRuns({ runsRoot })
}

function runMeta(run) {
  return {
    runId: run.runId,
    runKey: run.runKey ?? null,
    startedAt: run.startedAt ?? null,
    finalizedAt: run.finalizedAt ?? null,
    runJsonReadable: run.runJsonReadable !== false,
    runJsonReadFailure: run.runJsonReadFailure ?? null,
    runDir: run.runDir,
  }
}

async function readPlanFile(readFile, path) {
  try {
    const value = await readFile(path)
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(String(value))
    return { bytes, text: bytes.toString('utf8'), path, missing: false }
  } catch (error) {
    if (error?.code === 'ENOENT') return { bytes: null, text: null, path, missing: true }
    throw error
  }
}

function planCandidate({ featureKey, runId, version, availableAt, loaded, run, completeness, evidenceIds, retrievedAt }) {
  return {
    run,
    path: loaded.path,
    bytes: loaded.bytes,
    text: loaded.text,
    createdAt: null,
    sourceRoot: featureKey,
    identity: plannerIdentity({
      featureKey, runId, version, digest: sha256Hex(loaded.bytes), retrievedAt, availableAt,
    }),
    completeness,
    provenance: {
      pageCreatedAt: null,
      versionAvailableAt: availableAt,
      versionEvidenceIds: evidenceIds,
    },
  }
}

function candidateFromLoaded({ item, loaded, featureKey, retrievedAt, versionReceipt }) {
  if (item.kind === 'run') {
    const meta = runMeta(item.run)
    const availableAt = meta.runJsonReadable ? (meta.finalizedAt ?? null) : null
    return planCandidate({
      featureKey, runId: item.run.runId, version: item.run.runId, availableAt, loaded,
      run: meta, retrievedAt,
      completeness: meta.runJsonReadable
        ? completeStatus('planner-plan-bytes')
        : unknownStatus('unreadable-planner-metadata'),
      evidenceIds: availableAt ? [`${item.run.runId}:finalized_at`] : [],
    })
  }
  const availableAt = versionReceipt?.availableAt ?? null
  return planCandidate({
    featureKey, runId: 'flat', version: versionReceipt?.version ?? null, availableAt, loaded,
    run: null, retrievedAt, completeness: completeStatus('planner-flat-plan'),
    evidenceIds: availableAt ? (versionReceipt?.versionEvidenceIds ?? []) : [],
  })
}

function plannedLocators({ plannerRoot, featureKey, runs }) {
  return [
    ...runs.map((run) => ({
      kind: 'run', run, locator: `${featureKey}/runs/${run.runId}/${PLAN_FILE}`, path: join(run.runDir, PLAN_FILE),
    })),
    {
      kind: 'flat', run: null, locator: `${featureKey}/${PLAN_FILE}`, path: join(plannerRoot, featureKey, PLAN_FILE),
    },
  ]
}

function canAfford(item, acc, budget) {
  if (acc.contentReads >= budget.maxContentReads) return false
  if (item.kind === 'run' && acc.runReads >= budget.maxRuns) return false
  return true
}

async function inspectLocator(item, acc, context) {
  if (!canAfford(item, acc, context.budget)) {
    return { ...acc, skippedLocators: [...acc.skippedLocators, item.locator] }
  }
  const loaded = await readPlanFile(context.readFile, item.path)
  const candidate = loaded.missing ? null : candidateFromLoaded({ item, loaded, ...context })
  return {
    ...acc,
    candidates: candidate ? [...acc.candidates, candidate] : acc.candidates,
    inspectedLocators: [...acc.inspectedLocators, item.locator],
    contentReads: acc.contentReads + 1,
    runReads: acc.runReads + (item.kind === 'run' ? 1 : 0),
    unreadable: acc.unreadable || (item.kind === 'run' && item.run.runJsonReadable === false),
  }
}

async function inspectAll(items, acc, context) {
  if (items.length === 0) return acc
  const [head, ...tail] = items
  return inspectAll(tail, await inspectLocator(head, acc, context), context)
}

function enumerationCompleteness({ unreadable, skipped }) {
  if (unreadable) return unknownStatus('unreadable-planner-metadata')
  if (skipped.length > 0) {
    return truncatedStatus({
      capReason: 'client-row-cap', reason: 'planner-content-cap', serverHasMore: true,
    })
  }
  return completeStatus('planner-enumerated')
}

function enumerationScope({ acc, listingRows, completeness }) {
  return {
    inspectedLocators: acc.inspectedLocators,
    skippedLocators: acc.skippedLocators,
    listingRows,
    contentReads: acc.contentReads,
    runReads: acc.runReads,
    pageCount: 0,
    requestCount: 0,
    continuation: acc.skippedLocators.length > 0 ? { skippedLocators: acc.skippedLocators } : null,
    complete: completeness.status === 'complete',
  }
}

export async function enumeratePlannerCandidates({
  plannerRoot,
  featureKey,
  listPlannerRuns = defaultListPlannerRuns,
  readFile = defaultReadFile,
  now,
  limits,
  versionReceipt = null,
}) {
  if (!nonempty(featureKey)) {
    const completeness = unknownStatus('missing-feature-id')
    return {
      reason: 'missing-feature-id', candidates: [], completeness,
      scope: enumerationScope({ acc: EMPTY_ACC, listingRows: 0, completeness }),
    }
  }
  const budget = plannerBudget(limits)
  const retrievedAt = isoNow(now)
  const listed = await Promise.resolve(listPlannerRuns({
    runsRoot: join(plannerRoot, featureKey, 'runs'),
  }))
  if (listed?.error) {
    const completeness = unknownStatus(listed.error)
    return {
      reason: listed.error, candidates: [], completeness,
      scope: enumerationScope({ acc: EMPTY_ACC, listingRows: 0, completeness }),
    }
  }
  const runs = listed?.runs ?? []
  const acc = await inspectAll(plannedLocators({ plannerRoot, featureKey, runs }), EMPTY_ACC, {
    budget, readFile, featureKey, retrievedAt, versionReceipt,
  })
  const completeness = enumerationCompleteness({
    unreadable: acc.unreadable, skipped: acc.skippedLocators,
  })
  return {
    reason: null, candidates: acc.candidates, completeness,
    scope: enumerationScope({ acc, listingRows: runs.length, completeness }),
  }
}

export function selectHistoricalPlannerPlan({ candidates, cutoffAt }) {
  const applicability = selectApplicableVersion({ candidates, cutoffAt })
  if (applicability.status !== 'applicable') return { applicability, plan: null }
  const plan = candidates.find((item) => (
    sourceIdentityEquals(item.identity, applicability.selectedIdentity)
  )) ?? null
  return { applicability, plan }
}

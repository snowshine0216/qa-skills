import { realpathSync } from 'node:fs'
import { readFile as defaultReadFile } from 'node:fs/promises'
import { extractSourceTextReleaseLabel } from '../evidence/laterEvidence.mjs'
import {
  addIo, buildExecutionSearch, deriveExecutionSearchStatus, distinctContentDigests,
  opaqueRunIdentity, opaqueSourceRootId,
} from './executionSearch.mjs'
import {
  emptyWalk, locateOriginals, readRuns, resolveExecutionRunsRoot, uniqueRuns, walkFeatureRuns,
} from './historicalExecutionWalk.mjs'

const listed = (value) => (Array.isArray(value) ? value : [])
const SKILL = 'qa-browser-test'
const emptyIo = () => ({ directoryList: 0, fileRead: 0, providerRequest: 0 })

export { resolveExecutionRunsRoot }

function originalRunDirectories(complaint) {
  return listed(complaint?.executionSources).map((row) => row.runDirectory).filter(Boolean)
}

function canonicalRoot(sourceRoot) {
  try {
    return realpathSync(sourceRoot)
  } catch {
    return String(sourceRoot)
  }
}

function runFolderId(runDir) {
  return String(runDir).split('/').filter(Boolean).at(-1)
}

function opaqueRun(sourceRoot, runDir) {
  return opaqueRunIdentity(opaqueSourceRootId(canonicalRoot(sourceRoot)), runFolderId(runDir))
}

function sourceTextOf(history) {
  return [history.manifest, history.journal, history.run, history.summary]
    .map((value) => (value == null ? '' : JSON.stringify(value))).join('\n')
}

function labeledEvent(event, fallback) {
  const releaseLabel = extractSourceTextReleaseLabel(event.evidence)
    ?? extractSourceTextReleaseLabel(event)
    ?? fallback
  return { ...event, releaseLabel }
}

function mergeExecutionHistories(histories, featureKey) {
  const rows = listed(histories)
  const fallback = extractSourceTextReleaseLabel(rows.map((row) => sourceTextOf(row)).join('\n'))
  const events = rows.flatMap((history) => listed(history.journal?.events)
    .map((event) => labeledEvent(event, history.run?.releaseLabel ?? fallback)))
  const attempts = rows.flatMap((history) => listed(history.attempts))
  const units = rows.flatMap((history) => listed(history.manifest?.execution_units))
  const manifest = rows.find((history) => history.manifest)?.manifest ?? null
  return {
    manifest: manifest == null ? null : { ...manifest, execution_units: units },
    journal: { events },
    run: { ...(rows.at(-1)?.run ?? {}), featureKey, releaseLabel: fallback },
    attempts,
    task: { feature_id: featureKey },
  }
}

function searchFrom(featureKey, executionRoots, walked, loaded, budget) {
  const contentDigests = distinctContentDigests(loaded.files ?? [])
  const status = deriveExecutionSearchStatus({
    attempted: executionRoots.length > 0 || walked.runs.length > 0,
    truncated: walked.truncated || loaded.truncated,
    permissionDenied: walked.permissionDenied || loaded.permissionDenied,
    missingRoot: walked.missing === true && contentDigests.length === 0,
    itemCount: contentDigests.length,
  })
  return buildExecutionSearch({
    featureKey,
    sourceRootIds: executionRoots.map((root) => opaqueSourceRootId(canonicalRoot(root))),
    inspectedRunIds: (loaded.inspected ?? []).map((row) => opaqueRun(row.sourceRoot, row.runDir)),
    skippedRunIds: (loaded.skipped ?? []).map((row) => opaqueRun(row.sourceRoot, row.runDir)),
    status,
    reason: loaded.reason ?? walked.reason,
    complete: status === 'captured' || status === 'not-found-in-scope',
    io: addIo(walked.io, loaded.io),
    contentDigests,
    maxRuns: budget?.localLimits?.maxRuns ?? null,
    maxFiles: budget?.localLimits?.maxFiles ?? null,
  })
}

export async function listHistoricalExecutions({
  budget, requestBudget, featureKey, complaint, readFile = defaultReadFile,
} = {}) {
  const executionRoots = listed(budget?.historical?.roots?.executionRoots)
  const originals = originalRunDirectories(complaint)
  const walked = originals.length > 0
    ? locateOriginals(originals, executionRoots)
    : await walkFeatureRuns({
      executionRoots, featureKey, skill: SKILL, requestBudget, acc: emptyWalk(),
    })
  const loaded = await readRuns(uniqueRuns(walked.runs), {
    histories: [], files: [], inspected: [], skipped: [], used: 0,
    truncated: walked.truncated, permissionDenied: walked.permissionDenied,
    reason: walked.reason, io: emptyIo(),
  }, { requestBudget, readFile, maxRuns: budget?.localLimits?.maxRuns ?? 30 })
  return {
    ...mergeExecutionHistories(loaded.histories, featureKey),
    executionSearch: searchFrom(featureKey, executionRoots, walked, loaded, budget),
  }
}

import { readFile as defaultReadFile } from 'node:fs/promises'
import { join } from 'node:path'
import { listRuns } from '../../../../../lib/run-trace/runRegistry.mjs'
import { selectApplicableVersion } from './applicability.mjs'
import { completeStatus, unknownStatus } from './completeness.mjs'
import { createSourceIdentity, isoNow, nonempty, sha256Hex } from './identity.mjs'

const PLAN_FILE = 'qa_plan_final.md'

export function defaultListPlannerRuns({ runsRoot }) {
  return listRuns({ runsRoot })
}

async function readPlanFile(readFile, path) {
  try {
    const value = await readFile(path)
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(String(value))
    return { bytes, text: bytes.toString('utf8'), path }
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

function plannerIdentity({ runId, digest, retrievedAt, availableAt }) {
  return createSourceIdentity({
    kind: 'planner',
    origin: 'local',
    id: runId,
    version: runId,
    digest,
    retrievedAt,
    availableAt,
  })
}

async function candidateFromRun({ run, readFile, retrievedAt }) {
  const loaded = await readPlanFile(readFile, join(run.runDir, PLAN_FILE))
  if (!loaded) return null
  const availableAt = run.finalizedAt ?? run.startedAt ?? null
  return {
    run,
    path: loaded.path,
    bytes: loaded.bytes,
    text: loaded.text,
    createdAt: run.startedAt ?? run.finalizedAt ?? null,
    identity: plannerIdentity({
      runId: run.runId,
      digest: sha256Hex(loaded.bytes),
      retrievedAt,
      availableAt,
    }),
    completeness: completeStatus('planner-plan-bytes'),
  }
}

export async function enumeratePlannerCandidates({
  plannerRoot,
  featureKey,
  listPlannerRuns = defaultListPlannerRuns,
  readFile = defaultReadFile,
  now,
}) {
  if (!nonempty(featureKey)) {
    return {
      reason: 'missing-feature-id',
      candidates: [],
      completeness: unknownStatus('missing-feature-id'),
    }
  }
  const retrievedAt = isoNow(now)
  const listed = await Promise.resolve(listPlannerRuns({
    runsRoot: join(plannerRoot, featureKey, 'runs'),
  }))
  if (listed?.error) {
    return {
      reason: listed.error,
      candidates: [],
      completeness: unknownStatus(listed.error),
    }
  }
  const fromRuns = []
  for (const run of listed?.runs ?? []) {
    const candidate = await candidateFromRun({ run, readFile, retrievedAt })
    if (candidate) fromRuns.push(candidate)
  }
  const flat = await readPlanFile(readFile, join(plannerRoot, featureKey, PLAN_FILE))
  const candidates = flat
    ? [...fromRuns, {
      path: flat.path,
      bytes: flat.bytes,
      text: flat.text,
      createdAt: null,
      identity: plannerIdentity({
        runId: 'flat',
        digest: sha256Hex(flat.bytes),
        retrievedAt,
        availableAt: null,
      }),
      completeness: completeStatus('planner-flat-plan'),
    }]
    : fromRuns
  return { reason: null, candidates, completeness: completeStatus('planner-enumerated') }
}

export function selectHistoricalPlannerPlan({ candidates, cutoffAt }) {
  const applicability = selectApplicableVersion({ candidates, cutoffAt })
  if (applicability.status !== 'applicable') return { applicability, plan: null }
  const plan = candidates.find((item) => item.identity.id === applicability.selectedIdentity.id) ?? null
  return { applicability, plan }
}

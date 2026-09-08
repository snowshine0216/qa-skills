import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import {
  assertSafeActionId,
  preventionActionsPath,
  preventionDir,
  preventionDossierPath,
  preventionEvaluationsPath,
  preventionMetricsPath,
  preventionTrialsPath,
} from './paths.mjs'

const hasKeys = (value) => value != null && typeof value === 'object' && Object.keys(value).length > 0

function dossiersOf(dossiers) {
  if (Array.isArray(dossiers)) return dossiers
  if (dossiers && typeof dossiers === 'object') return Object.values(dossiers)
  return []
}

const hasList = (value) => Array.isArray(value) && value.length > 0

export function preventionSnapshotBundle(analytics) {
  const prevention = analytics?.prevention
  if (prevention == null) return null
  const dossiers = dossiersOf(prevention.dossiers)
  const actions = prevention.actions ?? null
  const trials = prevention.trials ?? prevention.trial ?? null
  const evaluations = prevention.evaluations ?? prevention.evaluation ?? null
  const metrics = prevention.metrics ?? null
  if (!hasList(actions) && !hasList(metrics) && dossiers.length === 0 && !hasKeys(trials) && !hasKeys(evaluations)) {
    return null
  }
  return { actions, trials, evaluations, metrics, dossiers }
}

export async function writePreventionSnapshot(staging, bundle = {}) {
  const written = []
  const write = async (path, value) => {
    if (value == null) return
    await writeJsonAtomic(path, value)
    written.push(path)
  }
  await write(preventionActionsPath(staging), bundle.actions)
  await write(preventionTrialsPath(staging), bundle.trials)
  await write(preventionEvaluationsPath(staging), bundle.evaluations)
  await write(preventionMetricsPath(staging), bundle.metrics)
  for (const dossier of dossiersOf(bundle.dossiers)) {
    await write(preventionDossierPath(staging, dossier.actionId), dossier)
  }
  return written
}

async function readDossiers(snapshotRoot) {
  let names
  try {
    names = await readdir(join(preventionDir(snapshotRoot), 'dossiers'))
  } catch {
    return []
  }
  const files = names.filter((name) => name.endsWith('.json'))
  const entries = await Promise.all(files.map(async (name) => {
    const actionId = name.slice(0, -'.json'.length)
    try {
      assertSafeActionId(actionId)
    } catch {
      return null
    }
    return readJson(preventionDossierPath(snapshotRoot, actionId), null)
  }))
  return entries.filter(Boolean)
}

export async function readPreventionSnapshot(snapshotRoot) {
  return {
    actions: await readJson(preventionActionsPath(snapshotRoot), null),
    trials: await readJson(preventionTrialsPath(snapshotRoot), null),
    evaluations: await readJson(preventionEvaluationsPath(snapshotRoot), null),
    metrics: await readJson(preventionMetricsPath(snapshotRoot), null),
    dossiers: await readDossiers(snapshotRoot),
  }
}

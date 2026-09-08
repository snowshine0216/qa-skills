import { join } from 'node:path'

export function assertSafeActionId(actionId) {
  if (typeof actionId !== 'string' || actionId.includes('/') || actionId.includes('\\') || actionId.includes('..')) {
    throw new Error(`unsafe actionId: ${actionId}`)
  }
  return actionId
}

export function preventionDir(snapshotRoot) {
  return join(snapshotRoot, 'prevention')
}

export function preventionActionsPath(snapshotRoot) {
  return join(preventionDir(snapshotRoot), 'actions.json')
}

export function preventionTrialsPath(snapshotRoot) {
  return join(preventionDir(snapshotRoot), 'trials.json')
}

export function preventionEvaluationsPath(snapshotRoot) {
  return join(preventionDir(snapshotRoot), 'evaluations.json')
}

export function preventionMetricsPath(snapshotRoot) {
  return join(preventionDir(snapshotRoot), 'metrics.json')
}

export function preventionDossierPath(snapshotRoot, actionId) {
  return join(preventionDir(snapshotRoot), 'dossiers', `${assertSafeActionId(actionId)}.json`)
}

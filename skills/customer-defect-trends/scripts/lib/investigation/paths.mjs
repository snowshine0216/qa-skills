import { join } from 'node:path'
import { analyticsDir } from '../analytics/paths.mjs'

export function assertSafeFamilyId(familyId) {
  if (typeof familyId !== 'string' || familyId.includes('/') || familyId.includes('\\') || familyId.includes('..')) {
    throw new Error(`unsafe familyId: ${familyId}`)
  }
  return familyId
}

export function investigationDir(snapshotRoot) {
  return join(snapshotRoot, 'investigation')
}

export function investigationHypothesesPath(snapshotRoot) {
  return join(investigationDir(snapshotRoot), 'hypotheses.json')
}

export function investigationFindingsPath(snapshotRoot) {
  return join(investigationDir(snapshotRoot), 'findings.json')
}

export function investigationBatchPath(snapshotRoot) {
  return join(investigationDir(snapshotRoot), 'batch.json')
}

export function investigationDossierPath(snapshotRoot, familyId) {
  return join(investigationDir(snapshotRoot), 'dossiers', `${assertSafeFamilyId(familyId)}.json`)
}

export function analyticsContrastsPath(snapshotRoot) {
  return join(analyticsDir(snapshotRoot), 'contrasts.json')
}

import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportEvidence } from '../../../recovery/export.mjs'
import { createEvidenceStore } from '../../../evidence/store.mjs'
import { snapshot } from './history.mjs'

export function supplied(payload = snapshot(), sourceKey = 'cohorts:frozen-v1') {
  return { apiVersion: 'q4-workflow/v1', permitted: true, bundle: exportEvidence({
    apiVersion: 'q4-workflow/v1', permitted: true,
    append: { id: 'cohort-frozen', kind: 'customer-cohorts', expectedRevision: null,
      sourceKey, actor: 'fixture-steward', recordedAt: '2027-02-01T10:00:00+08:00', payload }
  }).export }
}

export function fixture() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'q4-cohorts-'))
  return { root, store: createEvidenceStore({ fixtureRoot: join(root, 'records') }),
    cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

export const reviewRequest = (read, overrides = {}) => ({ apiVersion: 'q4-workflow/v1',
  id: read.id, sourceKey: 'cohorts:review-v1', expectedRevision: read.headRevisionId,
  revisionId: read.resultRevisionId, digest: read.digest, action: 'accept', reviewer: 'fixture-reviewer',
  reviewedAt: '2027-02-02T10:00:00+08:00', ...overrides })

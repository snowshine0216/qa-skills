import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { exportEvidence } from '../../../../../../lib/q4-workflow/recovery/export.mjs'
import { importCustomerCohorts } from '../../../../../../lib/q4-workflow/customer-cohorts/workflow/import.mjs'
import { readCustomerCohorts } from '../../../../../../lib/q4-workflow/customer-cohorts/workflow/read.mjs'
import { reviewCustomerCohorts } from '../../../../../../lib/q4-workflow/customer-cohorts/workflow/review.mjs'

const emptyFixture = () => ({ contract: 'customer-cohorts/v1', sourceRules: { id: 'self-test', version: '1' },
  mapping: { id: 'self-test', version: '1', sourceId: 'self-test', authoritative: true, frozen: true, products: {}, statuses: {} },
  inventory: { sourceId: 'self-test', authoritative: true, status: 'complete', keys: [], total: 0 },
  issues: [], sources: [{ sourceId: 'self-test', authoritative: true, status: 'complete', coverage: 'Empty synthetic census' }] })

export async function runSelfTest() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'customer-cohorts-self-test-'))
  try {
    const store = createEvidenceStore({ fixtureRoot: root })
    const bundle = exportEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, append: { id: 'cohort-self-test',
      kind: 'customer-cohorts', expectedRevision: null, sourceKey: 'self-test:import', actor: 'self-test',
      recordedAt: '2027-02-01T00:00:00+08:00', payload: emptyFixture() } }).export
    const imported = await importCustomerCohorts({ apiVersion: 'q4-workflow/v1', permitted: true, bundle }, { store })
    const read = await readCustomerCohorts(bundle.id, { store })
    const reviewed = await reviewCustomerCohorts({ apiVersion: 'q4-workflow/v1', id: read.id,
      expectedRevision: read.headRevisionId, revisionId: read.resultRevisionId, digest: read.digest,
      sourceKey: 'self-test:review', reviewer: 'self-test', action: 'accept', reviewedAt: '2027-02-02T00:00:00+08:00' }, { store })
    if (imported.exitCode !== 0 || !imported.save.verified || read.review?.state !== 'pending' ||
      read.projection?.quarters.Q3.fixedProportion !== null || reviewed.review?.state !== 'accepted') throw new Error('SELF_TEST_FAILED')
    return { apiVersion: 'q4-workflow/v1', exitCode: 0, status: 'self-test-passed',
      boundary: 'Synthetic temporary-store import/read/exact-review/no-ratio projection', actualCustomerReadiness: false }
  } finally { rmSync(root, { recursive: true, force: true }) }
}

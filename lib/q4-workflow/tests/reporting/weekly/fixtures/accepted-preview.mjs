import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../evidence/store.mjs'
import { importGoalEvidence, readGoalEvidence } from '../../../../goals/api.mjs'
import { snapshot, request as inventoryRequest } from '../../../goals/fixtures/inventory.mjs'

export const cutoff = '2026-10-16T16:00:00+08:00'
export const preparedAt = '2026-10-16T16:05:00+08:00'
export async function setup() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'q4-weekly-')))
  const store = createEvidenceStore({ fixtureRoot: root })
  const payload = snapshot()
  await importGoalEvidence(inventoryRequest(payload), { store })
  const inventory = await readGoalEvidence({ id: payload.inventoryId }, { store })
  const inventoryRef = { id: inventory.id, revisionId: inventory.headRevisionId, digest: inventory.save.digest }
  return { root, store, inventoryRef, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}
export const request = inventoryRef => ({ apiVersion: 'q4-workflow/v1', permitted: true,
  id: 'weekly-fixture', expectedRevision: null, sourceKey: 'fixture:weekly:request', actor: 'fixture-steward',
  preparedAt, asOf: cutoff, weekStart: '2026-10-12T00:00:00+08:00', inventoryRef, sourceRefs: [],
  proposalContext: { state: 'unknown', reason: 'Manager priorities not agreed' } })

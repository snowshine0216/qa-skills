import { afterEach } from 'vitest'
import { rmSync } from 'node:fs'
import * as risk from '../../risk/workflow.mjs'
import { reviewedScenario } from '../risk/fixtures.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
export const at = '2026-10-16T10:00:00+08:00'
export async function setup(now = at, options = {}) {
  const fixture = await reviewedScenario(risk, { now, ...options })
  roots.push(fixture.root)
  const concern = await risk.readRiskEvidence('concern-9', { store: fixture.store })
  return { ...fixture, concern, clock: () => now }
}
export function request(concern, changes = {}) {
  return { apiVersion: 'q4-workflow/v1', permitted: true, sourceKey: 'checkin:first', actor: 'operator',
    expectedRevision: null, concernRef: { id: concern.id, revisionId: concern.resultRevisionId, digest: concern.digest, headRevisionId: concern.headRevisionId },
    triggers: ['daily', 'event'], answers: [], calendar: { status: 'unknown', reason: 'Holiday/leave coverage not supplied' },
    driverReceipt: { status: 'unavailable', sourceId: 'dot', reason: 'Offline fixture; manual path explicitly selected' }, ...changes }
}

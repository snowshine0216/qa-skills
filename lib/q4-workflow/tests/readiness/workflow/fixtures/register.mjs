import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../evidence/store.mjs'
import { digestBytes } from '../../../../evidence/codec.mjs'

export const instant = '2026-10-16T10:00:00+08:00'
export const unknown = reason => ({ state: 'unknown', reason, provenance: 'offline-fixture' })
export function source() {
  const content = 'Hypothetical independent register; no operational proof'
  return { sourceId: 'register', kind: 'independent-inventory', owner: 'fixture-owner', scope: 'personal-Library',
    principal: unknown('No actual principal'), version: 'v1', asOf: instant, extractedAt: instant,
    sha256: digestBytes(content), status: 'complete', coverage: { state: 'complete', omissions: [] },
    fieldAuthority: { access: 'source-owner', baseline: 'history-owner' },
    evidence: [{ evidenceId: 'fixture', content, sha256: digestBytes(content), sanitized: true }] }
}
export function register() {
  return { domainVersion: 'q4-readiness/v1', id: 'readiness-fixture', mode: 'offline', hypothetical: true,
    scope: 'personal-Library', asOf: instant, sources: [source()], review: { state: 'pending' },
    gates: ['access', 'capacity', 'effort', 'lead-time', 'freeze', 'RV', 'GA', 'staffing', 'activation-authority', 'baseline'].map(id => ({ id,
      ownerRole: id === 'baseline' ? 'history-owner' : 'source-owner', scope: 'personal-Library', requiredReceipt: id,
      status: 'unknown', sourceIds: ['register'], asOf: instant, receipt: null,
      gaps: ['Actual receipt unavailable'], dependencies: [], forecast: unknown('No actual forecast') })),
    requiredGroups: { prospectiveFC: ['access', 'capacity', 'effort', 'lead-time', 'freeze', 'RV', 'GA', 'staffing', 'activation-authority'], comparison: ['baseline'] },
    checkpoints: ['2026-10-16', '2026-10-23', '2026-10-30'].map(date => ({ date, completedGates: [],
      blockers: ['Access/capacity/release receipts unknown'], displacedWork: [], revisedForecast: unknown('Conditional checkpoint only') })) }
}
export function request(payload = register(), kind = 'readiness-register', sourceKey = 'fixture:register:v1') {
  return { apiVersion: 'q4-workflow/v1', permitted: true, append: { id: payload.id, kind, expectedRevision: null,
    sourceKey, actor: 'fixture-steward', recordedAt: instant, payload } }
}
export function setup() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'q4-T16-')))
  return { root, store: createEvidenceStore({ fixtureRoot: root }), clock: () => instant,
    cleanup: () => rmSync(root, { recursive: true, force: true }) }
}
export function verifiedRegister() {
  const payload = register()
  return { ...payload, sources: payload.sources.map(item => ({ ...item,
    fieldAuthority: Object.fromEntries(payload.gates.map(gate => [gate.requiredReceipt, gate.ownerRole])) })),
    gates: payload.gates.map(gate => ({ ...gate, status: gate.id === 'baseline' ? 'unknown' : 'verified', gaps: [],
      receipt: gate.id === 'baseline' ? null : { sourceId: 'register', kind: gate.requiredReceipt, scope: gate.scope,
        ownerRole: gate.ownerRole, asOf: instant, digest: payload.sources[0].sha256,
        review: { state: 'accepted', reviewer: 'fixture-reviewer', reviewedAt: instant, digest: payload.sources[0].sha256 } } })) }
}

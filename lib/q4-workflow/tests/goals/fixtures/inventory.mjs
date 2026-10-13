import { mkdtempSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../evidence/store.mjs'
import { digestBytes } from '../../../evidence/codec.mjs'

export const asOf = '2026-10-13T10:00:00+08:00'
export const names = ['Customer Issue Process', 'Feature Quality Accountability', 'AI Utilization and Automation',
  'Learning & Capability', 'Quality & Release Cadence', 'Global Collaboration']
export const ids = ['customer', 'feature', 'ai', 'learning', 'release', 'collaboration']
const hashes = ['23e4ed91eab11cf7cbcd88eaafd6fddeae05bfe9938aac6503892e487c5a3f40',
  '6fa3ffd350c01d59577834d952175584e22c019a583ae44f9b1432e1921903bc',
  'f91efb0162550c62de609a9015b2252246afee80a5dda4947504aadb49ce8e3e',
  '01385678e79f9a2c85e60361df34936ae3c7798b9696fbc80e396ad90d3f3f62',
  'fff8ca0ee12fc6d0a5af5e88b66c143f267f558e559f735b306950e6786a2bdd',
  '2ec68dc899c672c960dd9edbcd23a9eeb04678303bffdf509f2cb9547a8010af',
  '1e903aa05683ec3c9ca2ba19e9e8ea5f023b9519cedf569a5e215031be813f83',
  '3db1bc02d0315cc970273a08e569379dc289ee95c421b5038be2c7dec00e4351']
const issues = [925, 926, 927, 928, 929, 930, 931, 933]
const comments = ['6116985243', '6116855315', '6117651776', '6117788582', '6117938718', '6118223827', '6118905938', '6118524406']
export const known = value => ({ state: 'known', value, provenance: 'fixture-source' })
export const unknown = reason => ({ state: 'unknown', reason, provenance: 'fixture-source' })
export function snapshot() {
  const content = 'Curated independent inventory; no live evidence'
  const evidence = [{ evidenceId: 'inventory-bytes', content, sha256: digestBytes(content), sanitized: true }]
  return { domainVersion: 'q4-goals/v1', inventoryId: 'goals-fixture', asOf,
    authorities: issues.map((issue, i) => ({ url: `https://github.com/xuyin_mstr/qa-skills/issues/${issue}#issuecomment-${comments[i]}`,
      sha256: hashes[i], hashNormalization: 'utf8-trim', version: 'accepted-2026-10-12' })),
    sources: [{ sourceId: 'register', kind: 'independent-inventory', owner: 'fixture-source-owner', scope: 'curated-only',
      principal: unknown('Operational principal not tested'), version: 'register-v1', asOf, extractedAt: asOf,
      sha256: digestBytes(content), status: 'complete', coverage: { state: 'complete', omissions: [] },
      fieldAuthority: { population: 'assignment-register', behavior: 'not-supplied' }, evidence }],
    goals: ids.map((id, i) => ({ id, name: names[i], population: { id: `population-${id}`, basis: 'independent',
      rule: 'Assigned fixture units, including uncaptured work', version: '1', owner: 'fixture-steward', scope: 'curated-only',
      applicability: known(true), asOf, sourceIds: ['register'], review: { state: 'accepted', reviewer: 'fixture-source-reviewer' },
      completeness: 'complete', unknownMembership: [], omissions: [] },
      units: [{ id: `unit-${id}`, underlyingWorkId: 'shared-work', membership: known(true), applicability: known(true),
        disposition: ['uncaptured', 'failed', 'blocked', 'pending', 'rejected', 'interrupted'][i], surface: 'outside-Library',
        artifact: unknown('No artifact'), sourceIds: ['register'], resourceRefs: [{ identity: 'shared-call', kind: 'usage',
          sourceId: 'register', version: '1', allocation: unknown('No expense projection') }] }],
      records: [], metrics: [], protocols: [], conflicts: [], limitations: ['Fixtures are software proof only'] })),
    review: { state: 'pending' } }
}
export function request(payload = snapshot()) {
  return { apiVersion: 'q4-workflow/v1', permitted: true, append: { id: payload.inventoryId, kind: 'goal-inventory',
    expectedRevision: null, sourceKey: 'fixture:inventory:v1', actor: 'fixture-steward', recordedAt: asOf, payload } }
}
export function setup() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'q4-T12-')))
  return { root, store: createEvidenceStore({ fixtureRoot: root }), cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

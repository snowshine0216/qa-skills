import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readOriginSources } from '../../../../lib/http/originSources.mjs'
import { buildCasePacket } from '../../../../lib/investigation/casePacket.mjs'
import { publishCasePacket } from '../../../../lib/refresh/caseEvidence.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const SHARED = 'c'.repeat(64)
const PR = 'https://github.com/mstr-kiai/web-dossier/pull/20507'
const KEYS = Object.freeze([
  'BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942',
])

const node = (id, extra = {}) => ({
  id,
  status: extra.status ?? (id === 'tests' || id === 'action' ? 'not-attempted' : 'unknown'),
  evidenceIds: extra.evidenceIds ?? [],
  reason: extra.reason ?? (id === 'tests' || id === 'action' ? 'not-attempted' : 'not-collected'),
  nextAction: extra.nextAction ?? 'acquire-case-evidence',
})

const nodes = (overrides = {}) => KEYS.slice(0, 0).concat(
  ['customer', 'change', 'artifact', 'tests', 'investigation', 'action'],
).map((id) => node(id, overrides[id]))

const evidence = (id, extra = {}) => ({
  id, kind: extra.kind ?? 'issue', locator: extra.locator ?? null, digest: extra.digest ?? SHARED,
  role: extra.role ?? 'accepted-source', availableAt: extra.availableAt ?? '2025-11-01T00:00:00.000Z',
  retrievedAt: extra.retrievedAt ?? '2026-09-14T00:00:00.000Z',
})

const specs = (context) => ([
  {
    caseKey: 'BCIN-6936',
    complaint: { summary: 'Library filter X drops rows', reportBuild: '25.12', behaviorContract: null },
    source: { kind: 'feature', id: 'BCIN-9122', release: '25.11', decisionState: 'accepted' },
    nodes: nodes({
      customer: { status: 'supported', reason: 'customer-key' },
      change: { status: 'supported', evidenceIds: ['ev-source-bcin-9122'], reason: 'accepted-source-link' },
      tests: { status: 'unknown', reason: 'later-evidence-not-historical-coverage' },
    }),
    evidence: [evidence('ev-source-bcin-9122')],
    edges: [{
      from: 'customer', to: 'change', relation: 'accepted-source-link', status: 'supported',
      evidenceIds: ['ev-source-bcin-9122'],
    }],
    context,
  },
  {
    caseKey: 'BCIN-6968',
    complaint: { summary: 'Web filter Y drops rows', reportBuild: '25.12', behaviorContract: null },
    source: { kind: 'feature', id: 'BCIN-9122', release: '25.11', decisionState: 'accepted' },
    nodes: nodes({
      customer: { status: 'supported', reason: 'customer-key' },
      change: { status: 'supported', evidenceIds: ['ev-source-bcin-9122'], reason: 'accepted-source-link' },
    }),
    evidence: [evidence('ev-source-bcin-9122')],
    edges: [{
      from: 'customer', to: 'change', relation: 'accepted-source-link', status: 'supported',
      evidenceIds: ['ev-source-bcin-9122'],
    }],
    context,
  },
  {
    caseKey: 'BCDA-9507',
    complaint: { summary: 'iframe never paints the selected dossier', reportBuild: '25.12', behaviorContract: null },
    source: { kind: 'defect', id: 'DE332316', release: '25.08', decisionState: 'accepted' },
    nodes: nodes({
      customer: { status: 'supported', reason: 'customer-key' },
      change: { status: 'supported', evidenceIds: ['ev-pr-20507'], reason: 'fix-record-is-not-introducing-change' },
      artifact: { status: 'unknown', reason: 'pr-link-is-not-affected-artifact' },
      tests: { status: 'unknown', reason: 'artifact-applicability-unresolved' },
    }),
    evidence: [evidence('ev-pr-20507', { kind: 'pull-request', locator: PR, role: 'fixing', digest: 'e'.repeat(64) })],
    edges: [{
      from: 'change', to: 'artifact', relation: 'fixing-change', status: 'supported',
      evidenceIds: ['ev-pr-20507'],
    }],
    context,
  },
  {
    caseKey: 'BCDA-8065',
    complaint: { summary: 'same-release dossier export truncates', reportBuild: '25.12', behaviorContract: null },
    source: { kind: 'feature', id: 'BCDA-6766', release: '25.12', decisionState: 'accepted' },
    nodes: nodes({
      customer: { status: 'supported', reason: 'customer-key' },
      change: { status: 'supported', evidenceIds: ['ev-source-bcda-6766'], reason: 'accepted-source-link' },
      artifact: { status: 'unknown', reason: 'artifact-inclusion-unresolved' },
    }),
    evidence: [evidence('ev-source-bcda-6766', { digest: 'd'.repeat(64) })],
    edges: [{
      from: 'customer', to: 'change', relation: 'accepted-source-link', status: 'supported',
      evidenceIds: ['ev-source-bcda-6766'],
    }],
    context,
  },
  {
    caseKey: 'BCFR-4871',
    complaint: { summary: 'reviewed unknown origin remains null', reportBuild: '25.12', behaviorContract: null },
    source: null,
    nodes: nodes({
      change: { status: 'unknown', reason: 'bounded-search-incomplete' },
    }),
    evidence: [],
    edges: [],
    context,
  },
  {
    caseKey: 'BCED-4942',
    complaint: { summary: 'later-label iframe never paints', reportBuild: '25.12', behaviorContract: null },
    source: { kind: 'other', id: 'NDE-iframe', release: '26.02', decisionState: 'accepted' },
    nodes: nodes({
      customer: { status: 'supported', reason: 'customer-key' },
      change: { status: 'supported', evidenceIds: ['ev-source-nde'], reason: 'accepted-source-link' },
    }),
    evidence: [evidence('ev-source-nde', { digest: 'f'.repeat(64) })],
    edges: [{
      from: 'customer', to: 'change', relation: 'accepted-source-link', status: 'supported',
      evidenceIds: ['ev-source-nde'],
    }],
    context,
  },
])

export async function seedInvestigationFixture({ outputRoot }) {
  const pins = await readOriginSources({ outputRoot })
  if (pins.error) throw new Error(pins.error)
  const published = []
  for (const spec of specs(pins.context)) {
    const packet = buildCasePacket(spec)
    const result = await publishCasePacket({
      outputRoot, packet, expectedContext: pins.context,
    })
    if (result.error) throw new Error(result.error)
    published.push({ caseKey: spec.caseKey, pointer: result.pointer, packet: result.packet })
  }
  const manifest = JSON.parse(await readFile(resolve(here, 'investigation/manifest.json'), 'utf8'))
  return { context: pins.context, published, manifest, keys: KEYS }
}

export async function publishInvestigationRevision({ outputRoot, packet, summary }) {
  const pins = await readOriginSources({ outputRoot })
  if (pins.error) throw new Error(pins.error)
  const next = buildCasePacket({
    caseKey: packet.caseKey,
    context: { ...pins.context, caseRevision: null },
    complaint: { ...packet.complaint, summary },
    source: packet.source,
    nodes: packet.nodes,
    edges: packet.edges,
    evidence: packet.evidence,
    limitations: packet.limitations,
  })
  return publishCasePacket({ outputRoot, packet: next, expectedContext: pins.context })
}

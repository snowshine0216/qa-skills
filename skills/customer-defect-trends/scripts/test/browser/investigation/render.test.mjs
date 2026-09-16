import { describe, expect, it } from 'vitest'
import { renderInvestigation } from '../../../../static/investigation/render.mjs'
import { renderShell } from '../../../../static/render-shell.mjs'

const NODE_IDS = Object.freeze([
  'customer', 'change', 'artifact', 'tests', 'investigation', 'action',
])

const node = (id, extra = {}) => ({
  id,
  status: extra.status ?? 'unknown',
  evidenceIds: extra.evidenceIds ?? [],
  reason: extra.reason ?? 'not-collected',
  nextAction: extra.nextAction ?? 'acquire-case-evidence',
})

const packet = (overrides = {}) => ({
  schemaVersion: 'customer-defect-trends-case/v1',
  caseKey: overrides.caseKey ?? 'BCIN-6936',
  context: {
    snapshotId: 'snap', reviewRevision: 1, lineageRevision: 'b'.repeat(64),
    featureRelease: null, bundleVersion: null,
    caseRevision: overrides.caseRevision ?? null, definitionVersion: 'customer-origins/v1',
  },
  availability: overrides.availability ?? 'not-collected',
  complaint: {
    summary: overrides.summary ?? 'filter chip does not apply',
    reportBuild: '25.12',
    behaviorContract: overrides.behaviorContract ?? null,
  },
  source: overrides.source === undefined
    ? { kind: 'feature', id: 'BCIN-9122', release: '25.11', decisionState: 'accepted', proofStatus: 'absent' }
    : overrides.source,
  nodes: overrides.nodes ?? NODE_IDS.map((id) => node(id, id === 'tests' || id === 'action'
    ? { status: 'not-attempted', reason: 'not-attempted' }
    : {})),
  edges: overrides.edges ?? [],
  evidence: overrides.evidence ?? [],
  limitations: overrides.limitations ?? [],
})

const queueRow = (caseKey, extra = {}) => ({
  caseKey,
  summary: extra.summary ?? `${caseKey} summary`,
  reportBuild: '25.12',
  source: extra.source ?? null,
  availability: extra.availability ?? 'captured',
  caseRevision: extra.caseRevision ?? 'a'.repeat(64),
  artifactDigest: extra.artifactDigest ?? 'd'.repeat(64),
  reason: extra.reason ?? null,
})

const stateOf = (overrides = {}) => ({
  view: 'investigation',
  reportBuild: '25.12',
  selectedCase: overrides.selectedCase ?? 'BCIN-6936',
  origin: overrides.origin ?? null,
  projection: overrides.projection ?? null,
  investigation: {
    queue: overrides.queue ?? [
      queueRow('BCIN-6936', { source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' } }),
      queueRow('BCIN-6968', { source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' } }),
      queueRow('BCDA-9507', { source: { kind: 'defect', id: 'DE332316', release: '25.08' } }),
      queueRow('BCDA-8065', { source: { kind: 'feature', id: 'BCDA-6766', release: '25.12' } }),
      queueRow('BCFR-4871', { source: null }),
      queueRow('BCED-4942', { source: { kind: 'other', id: 'NDE-iframe', release: '26.02' } }),
    ],
    packet: overrides.packet ?? packet(),
    displayedCaseKey: overrides.displayedCaseKey ?? 'BCIN-6936',
    requestedCaseKey: overrides.requestedCaseKey ?? 'BCIN-6936',
    selectedNode: overrides.selectedNode ?? null,
    queueScroll: overrides.queueScroll ?? 0,
    stale: overrides.stale ?? false,
    refreshNeeded: overrides.refreshNeeded ?? false,
    detailStatus: overrides.detailStatus ?? { kind: 'ready' },
    queueStatus: overrides.queueStatus ?? { kind: 'ready' },
  },
})

const nodeOrder = (html) => [...html.matchAll(/data-node-id="([^"]+)"/g)].map((row) => row[1])

describe('investigation workspace render', () => {
  it('action slot shows linked proposal state without implying approval or implementation and keeps six node order', () => {
    const linked = renderInvestigation(stateOf({
      projection: {
        analytics: {
          caseMechanisms: [],
          prevention: {
            actions: [{
              actionId: 'action-proposed',
              state: 'proposed',
              version: 'v1',
              verification: { status: 'unverified' },
              trialStatus: 'backlog',
              effectiveness: { label: 'not-evaluable' },
              links: { caseKeys: ['BCIN-6936'], findingIds: [] },
            }],
          },
        },
      },
    }))
    const action = linked.match(/<div class="learning" data-proposed-action[\s\S]*?<\/div>/)?.[0] ?? ''

    expect(action).toMatch(/data-action-state="proposed"/)
    expect(action).toMatch(/data-verification-status="unverified"/)
    expect(action).toMatch(/data-trial-status="backlog"/)
    expect(action).toMatch(/data-effectiveness="not-evaluable"/)
    expect(action).toMatch(/proposed/)
    expect(action).toMatch(/unverified/)
    expect(action).toMatch(/backlog/)
    expect(action).toMatch(/not-evaluable/)
    expect(action).not.toMatch(/approved|implemented/)
    expect(nodeOrder(linked)).toEqual([...NODE_IDS])

    const unlinked = renderInvestigation(stateOf())
    expect(unlinked.match(/data-proposed-action[\s\S]*?<\/div>/)?.[0]).toMatch(/not-attempted/)
  })

  it('six nodes are present and ordered for every ticket', () => {
    for (const caseKey of ['BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942']) {
      const html = renderInvestigation(stateOf({
        selectedCase: caseKey,
        displayedCaseKey: caseKey,
        packet: packet({ caseKey, source: caseKey === 'BCFR-4871' ? null : undefined }),
      }))
      expect(nodeOrder(html)).toEqual([...NODE_IDS])
      expect(html).toMatch(`data-pinned-case`)
      expect(html).toMatch(`data-case-key="${caseKey}"`)
      const dossier = html.indexOf('data-pinned-case')
      const support = html.indexOf('data-supporting-evidence')
      const action = html.indexOf('data-proposed-action')
      expect(support).toBeGreaterThan(dossier)
      expect(action).toBeGreaterThan(support)
      expect(html).toMatch(/data-case-queue/)
      expect(html).not.toMatch(/data-investigation-summary|data-stat="population"|data-health|data-split/)
    }
  })

  it('customer key opens a dossier without familyId', () => {
    const html = renderInvestigation(stateOf({
      packet: packet({ caseKey: 'BCDA-9507', availability: 'not-collected', caseRevision: null }),
      selectedCase: 'BCDA-9507',
      displayedCaseKey: 'BCDA-9507',
    }))
    expect(html).toMatch(/data-pinned-case/)
    expect(html).toMatch(/BCDA-9507/)
    expect(html).not.toMatch(/familyId|fam-/)
    expect(html).toMatch(/data-dossier-not-collected/)
    expect(nodeOrder(html)).toEqual([...NODE_IDS])
  })

  it('source ticket kind is retained', () => {
    const defect = renderInvestigation(stateOf({
      selectedCase: 'BCDA-9507',
      displayedCaseKey: 'BCDA-9507',
      packet: packet({
        caseKey: 'BCDA-9507',
        source: { kind: 'defect', id: 'DE332316', release: '25.08', decisionState: 'accepted', proofStatus: 'absent' },
      }),
    }))
    expect(defect).toMatch(/defect/)
    expect(defect).toMatch(/DE332316/)
    expect(defect).toMatch(/25\.08/)
    expect(defect).not.toMatch(/Introducing PR|deployed artifact|historical tests|CDA proof/)
    const unknown = renderInvestigation(stateOf({
      selectedCase: 'BCFR-4871',
      displayedCaseKey: 'BCFR-4871',
      packet: packet({ caseKey: 'BCFR-4871', source: null }),
    }))
    expect(unknown).toMatch(/reviewed unknown|unknown origin/i)
    const later = renderInvestigation(stateOf({
      selectedCase: 'BCED-4942',
      displayedCaseKey: 'BCED-4942',
      packet: packet({
        caseKey: 'BCED-4942',
        source: { kind: 'other', id: 'NDE-iframe', release: '26.02', decisionState: 'accepted', proofStatus: 'absent' },
      }),
    }))
    expect(later).toMatch(/other/)
    expect(later).toMatch(/NDE-iframe/)
    expect(later).toMatch(/26\.02/)
    expect(later).not.toMatch(/kind">feature/)
  })

  it('fix record is not automatically introducing code', () => {
    const html = renderInvestigation(stateOf({
      selectedCase: 'BCDA-9507',
      displayedCaseKey: 'BCDA-9507',
      packet: packet({
        caseKey: 'BCDA-9507',
        source: { kind: 'defect', id: 'DE332316', release: '25.08', decisionState: 'accepted', proofStatus: 'absent' },
        nodes: NODE_IDS.map((id) => node(id, id === 'change'
          ? { status: 'supported', reason: 'fix-record-is-not-introducing-change', evidenceIds: ['ev-pr'] }
          : id === 'artifact'
            ? { status: 'unknown', reason: 'pr-link-is-not-affected-artifact' }
            : {})),
        edges: [{
          from: 'change', to: 'artifact', relation: 'fixing-change', status: 'supported',
          evidenceIds: ['ev-pr'], reason: null, nextAction: null,
        }],
        evidence: [{
          id: 'ev-pr', kind: 'pull-request', role: 'fixing',
          locator: 'https://github.com/mstr-kiai/web-dossier/pull/20507',
        }],
      }),
    }))
    expect(html).toMatch(/fixing/)
    expect(html).not.toMatch(/data-relation="introducing-change"|relation="introducing-change"/)
    expect(html).toMatch(/fix-record-is-not-introducing-change|not automatically introducing/i)
  })

  it('same source capture supports separate complaint judgments', () => {
    const shared = {
      id: 'ev-source-bcin-9122', kind: 'issue', digest: 'c'.repeat(64),
      locator: null, role: 'accepted-source',
    }
    const first = renderInvestigation(stateOf({
      packet: packet({
        summary: 'Library filter X drops rows',
        evidence: [shared],
        nodes: NODE_IDS.map((id) => node(id, id === 'change' ? { evidenceIds: [shared.id], status: 'supported' } : {})),
      }),
    }))
    const second = renderInvestigation(stateOf({
      selectedCase: 'BCIN-6968',
      displayedCaseKey: 'BCIN-6968',
      packet: packet({
        caseKey: 'BCIN-6968',
        summary: 'Web filter Y drops rows',
        evidence: [shared],
        nodes: NODE_IDS.map((id) => node(id, id === 'change' ? { evidenceIds: [shared.id], status: 'supported' } : {})),
      }),
    }))
    expect(first).toMatch(/Library filter X/)
    expect(second).toMatch(/Web filter Y/)
    expect(first).not.toMatch(/Web filter Y/)
    expect(second).not.toMatch(/Library filter X/)
  })

  it('PR link alone leaves artifact applicability unresolved', () => {
    const html = renderInvestigation(stateOf({
      selectedCase: 'BCDA-9507',
      displayedCaseKey: 'BCDA-9507',
      packet: packet({
        caseKey: 'BCDA-9507',
        nodes: NODE_IDS.map((id) => {
          if (id === 'change') {
            return node(id, { status: 'supported', evidenceIds: ['ev-pr'], reason: 'candidate-pr-link' })
          }
          if (id === 'artifact') {
            return node(id, { status: 'unknown', reason: 'pr-link-is-not-affected-artifact' })
          }
          if (id === 'tests') {
            return node(id, { status: 'unknown', reason: 'artifact-applicability-unresolved' })
          }
          return node(id)
        }),
        evidence: [{
          id: 'ev-pr', kind: 'pull-request',
          locator: 'https://github.com/mstr-kiai/web-dossier/pull/20507',
        }],
      }),
    }))
    expect(html).toMatch(/web-dossier\/pull\/20507/)
    expect(html).toMatch(/pr-link-is-not-affected-artifact/)
    expect(html).toMatch(/artifact-applicability-unresolved/)
    expect(html).not.toMatch(/untested/)
  })

  it('unknown after bounded search differs from never searched', () => {
    const html = renderInvestigation(stateOf({
      selectedCase: 'BCFR-4871',
      displayedCaseKey: 'BCFR-4871',
      packet: packet({
        caseKey: 'BCFR-4871',
        source: null,
        nodes: NODE_IDS.map((id) => {
          if (id === 'change') {
            return node(id, { status: 'unknown', reason: 'bounded-search-incomplete' })
          }
          if (id === 'tests' || id === 'action') {
            return node(id, { status: 'not-attempted', reason: 'not-attempted' })
          }
          return node(id)
        }),
      }),
    }))
    expect(html).toMatch(/bounded-search-incomplete/)
    expect(html).toMatch(/not-attempted/)
    expect(html).not.toMatch(/PROPOSED: browser compatibility \+ pre\/post reproduction/)
    expect(html).not.toMatch(/searched-exhausted|never searched rewritten/)
  })

  it('investigation mobile preserves queue dossier support action order without page overflow', () => {
    const html = renderInvestigation(stateOf())
    const queue = html.indexOf('data-case-queue')
    const dossier = html.indexOf('data-pinned-case')
    const support = html.indexOf('data-supporting-evidence')
    const action = html.indexOf('data-proposed-action')
    expect(queue).toBeGreaterThan(-1)
    expect(dossier).toBeGreaterThan(queue)
    expect(support).toBeGreaterThan(dossier)
    expect(action).toBeGreaterThan(support)
    expect(html).toMatch(/c-layout/)
    const shell = renderShell({
      strip: '<div data-stat="population">67</div>',
      health: '<div data-health>ok</div>',
      split: 'escalated',
      navigation: '<nav data-destinations></nav>',
      main: html,
      view: 'investigation',
    })
    expect(shell).not.toMatch(/data-stat="population"/)
    expect(shell).not.toMatch(/data-health/)
    expect(shell).not.toMatch(/data-split/)
    const statistics = renderShell({
      strip: '<div data-stat="population">67</div>',
      health: '<div data-health>ok</div>',
      split: 'escalated',
      navigation: '<nav></nav>',
      main: '<p>stats</p>',
      view: 'statistics',
    })
    expect(statistics).toMatch(/data-stat="population"/)
    expect(statistics).toMatch(/data-health/)
    expect(statistics).toMatch(/data-split/)
  })

  it('tests node drawer shows historical assertion original attempt and later evidence', () => {
    const withEvidence = renderInvestigation(stateOf({
      selectedNode: 'tests',
      packet: {
        ...packet(),
        testEvidence: {
          schemaVersion: 'customer-defect-trends-test-evidence/v1',
          plans: [{ identity: { id: '20250601T000000Z-old', version: 'plan-v1' }, versionAvailableAt: '2025-06-02T00:00:00.000Z' }],
          assertions: [{ assertionId: 'CHK-01', assertionRef: 'assert-chk-01' }],
          attempts: [{
            attemptRef: 'att-a1', checkId: 'CHK-01', result: 'failed', finishedAt: '2026-01-15T10:00:00.000Z',
            applicability: { status: 'applicable', reason: 'product-and-cutoff' },
          }],
          laterEvidence: [{
            id: 'a-later-26.09', checkId: 'CHK-01', result: 'passed', finishedAt: '2026-09-01T00:00:00.000Z',
            product: { version: '26.09', component: 'Library' },
          }],
          cells: [{ id: 'cell-chk-01' }],
          acquisitionReceiptIds: ['rcpt-hist'],
        },
        limitations: [{
          code: 'historical-version-unavailable', message: 'bounded search incomplete',
          nextAction: 'retrieve-confluence-page',
        }],
      },
    }))
    expect(withEvidence).toMatch(/data-test-detail/)
    expect(withEvidence).toMatch(/data-historical-assertion/)
    expect(withEvidence).toMatch(/CHK-01/)
    expect(withEvidence).toMatch(/data-original-attempt/)
    expect(withEvidence).toMatch(/data-later-evidence/)
    expect(withEvidence).toMatch(/26\.09/)
    expect(withEvidence).not.toMatch(/not tested|not-tested/i)
  })
})

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { renderDrawer } from '../../../static/render-drawer.mjs'

const COMPONENTS_CSS = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../static/components.css'),
  'utf8',
)
const RESPONSIVE_CSS = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../static/responsive.css'),
  'utf8',
)

const row = {
  key: 'BCFR-C0001',
  defectRelease: 'Never',
  reportBuild: 'MicroStrategy ONE June 2025',
  escalated: true,
  regression: false,
  rcaClass: null,
  deliverySurface: [],
  capability: [],
  statusCategory: 'new',
  summary: 'Summary for BCFR-C0001',
  status: 'To Do',
  customers: ['Acme Fixture Co', 'Beta Fixture'],
}

const customers = [
  { slug: 'acme fixture co', label: 'Acme Fixture Co', count: 2 },
  { slug: 'beta fixture', label: 'Beta Fixture', count: 1 },
]

describe('renderDrawer', () => {
  it('finding drawer shows claim kind proof status and mechanism evidence refs without causal wording for associations', () => {
    const mechanism = renderDrawer({
      open: true,
      kind: 'finding',
      finding: {
        findingId: 'introduction:CASE-1',
        familyId: 'FAM-1',
        caseKey: 'CASE-1',
        claimKind: 'introduction',
        proofStatus: 'proven',
        evidenceRefs: ['sha256:proof-one', 'sha256:proof-two'],
      },
    })
    expect(mechanism).toMatch(/Claim kind/)
    expect(mechanism).toMatch(/introduction/)
    expect(mechanism).toMatch(/Proof status/)
    expect(mechanism).toMatch(/proven/)
    expect(mechanism).toMatch(/Mechanism evidence refs/)
    expect(mechanism).toMatch(/sha256:proof-one/)
    expect(mechanism).toMatch(/sha256:proof-two/)

    const association = renderDrawer({
      open: true,
      kind: 'finding',
      finding: {
        findingId: 'association:golden-scope',
        familyId: 'FAM-ASSOCIATION',
        claimKind: 'association',
        proofStatus: null,
      },
    })
    expect(association).toMatch(/association/)
    expect(association).not.toMatch(/caused|causal/i)
  })

  it('keeps Keys as the default view with Summary, Customer, and Status columns', () => {
    const html = renderDrawer({
      open: true,
      view: 'keys',
      rows: [row],
      customers,
    })
    expect(html).toMatch(/>Keys</)
    expect(html).toMatch(/>Customers</)
    expect(html).toMatch(/data-drawer-view-choice="keys"[^>]*aria-pressed="true"/)
    expect(html).toMatch(/data-bucket-list/)
    expect(html).toMatch(/<th>Key<\/th>/)
    expect(html).toMatch(/<th>Summary<\/th>/)
    expect(html).toMatch(/<th>Customer<\/th>/)
    expect(html).toMatch(/<th>Status<\/th>/)
    expect(html).toMatch(/<th>Defect Release<\/th>/)
    expect(html).toMatch(/<th>Build Number<\/th>/)
    expect(html).toMatch(/<th>Escalated<\/th>/)
    expect(html).toMatch(/<th>Regression<\/th>/)
    expect(html).toMatch(/Summary for BCFR-C0001/)
    expect(html).toMatch(/Acme Fixture Co, Beta Fixture/)
    expect(html).toMatch(/MicroStrategy ONE June 2025/)
    expect(html).toMatch(/>To Do</)
  })

  it('exposes an open drawer as a labelled modal dialog with Close first', () => {
    const html = renderDrawer({ open: true, view: 'keys', rows: [row], customers })
    expect(html).toMatch(/<aside data-drawer[^>]*role="dialog"[^>]*aria-modal="true"[^>]*aria-label="Drill-down"/)
    expect(html.indexOf('data-drawer-close')).toBeLessThan(html.indexOf('<h2>Bucket list</h2>'))
  })

  it('gives the wider desktop drawer an explicit Summary-first column layout', () => {
    const html = renderDrawer({ open: true, view: 'keys', rows: [row], customers })
    expect(html).toMatch(/<colgroup>/)
    expect(html).toMatch(/<col class="bucket-col-key" \/>/)
    expect(html).toMatch(/<col class="bucket-col-summary" \/>/)
    expect(html.indexOf('bucket-col-summary')).toBeLessThan(html.indexOf('<thead>'))
    const drawerRule = COMPONENTS_CSS.match(/\[data-drawer\]\s*\{[^}]*\}/)?.[0]
    expect(drawerRule).toMatch(/width:\s*min\(72rem,\s*100%\)/)
    expect(COMPONENTS_CSS).toMatch(/\.bucket-col-summary\s*\{\s*width:\s*30%;\s*\}/)
  })

  it('keeps only Key and Summary at useful widths in the mobile bucket table', () => {
    const mobile = RESPONSIVE_CSS.slice(RESPONSIVE_CSS.indexOf('@media (max-width: 620px)'))
    expect(mobile).toMatch(/\[data-bucket-list\]\s+\.bucket-col-key\s*\{\s*width:\s*28%;\s*\}/)
    expect(mobile).toMatch(/\[data-bucket-list\]\s+\.bucket-col-summary\s*\{\s*width:\s*72%;\s*\}/)
    expect(mobile).toMatch(/\[data-bucket-list\]\s+col:nth-child\(n \+ 3\)[\s\S]*\[data-bucket-list\]\s+th:nth-child\(n \+ 3\)[\s\S]*\[data-bucket-list\]\s+td:nth-child\(n \+ 3\)\s*\{[^}]*display:\s*none/)
  })

  it('renders Key as a new-tab Jira link and Details with data-issue-key', () => {
    const html = renderDrawer({
      open: true,
      view: 'keys',
      rows: [{
        ...row,
        jiraUrl: 'https://strategyagile.atlassian.net/browse/BCFR-C0001',
      }],
      customers,
    })
    expect(html).toMatch(
      /<a href="https:\/\/strategyagile\.atlassian\.net\/browse\/BCFR-C0001" target="_blank" rel="noopener noreferrer">BCFR-C0001<\/a>/,
    )
    expect(html).toMatch(/data-issue-key="BCFR-C0001"/)
    expect(html).toMatch(/>Details</)
  })

  it('falls back Key href to /browse/<key> when jiraUrl is missing', () => {
    const html = renderDrawer({
      open: true,
      view: 'keys',
      rows: [row],
      customers,
    })
    expect(html).toMatch(
      /<a href="\/browse\/BCFR-C0001" target="_blank" rel="noopener noreferrer">BCFR-C0001<\/a>/,
    )
    expect(html).toMatch(/data-issue-key="BCFR-C0001"/)
  })

  it('lists ranked customers for the open mark only', () => {
    const html = renderDrawer({
      open: true,
      view: 'customers',
      rows: [row],
      customers,
    })
    expect(html).toMatch(/data-customer-list/)
    expect(html).toMatch(/Acme Fixture Co/)
    expect(html).toMatch(/Beta Fixture/)
    expect(html).not.toMatch(/data-bucket-list/)
  })

  it('shows index-missing instead of fetching when the index is empty', () => {
    const html = renderDrawer({
      open: true,
      view: 'customers',
      rows: [row],
      customers: [],
      reason: 'index-missing',
    })
    expect(html).toMatch(/index-missing/)
    expect(html).not.toMatch(/data-customer-list/)
  })

  it('shows stripped customers, hasServiceNowCase, and a Jira link on issue detail', () => {
    const html = renderDrawer({
      open: true,
      issue: {
        key: 'BCFR-C0001',
        rcaGist: 'coverage note',
        project: 'BCFR',
        issueCategory: null,
        created: '2026-01-01T00:00:00.000Z',
        firstToDoneAt: null,
        statusCategory: 'new',
        reportBuild: 'MicroStrategy ONE June 2025',
        affectedCustomersText: 'Acme Fixture Co, Beta Fixture',
        hasServiceNowCase: true,
        jiraUrl: '/browse/BCFR-C0001',
      },
    })
    expect(html).toMatch(/Build Number/)
    expect(html).toMatch(/MicroStrategy ONE June 2025/)
    expect(html).toMatch(/Affected Customers/)
    expect(html).toMatch(/Acme Fixture Co, Beta Fixture/)
    expect(html).toMatch(/hasServiceNowCase/)
    expect(html).toMatch(/data-has-service-now="yes"/)
    expect(html).toMatch(/>Yes</)
    expect(html).toMatch(/href="\/browse\/BCFR-C0001"/)
    expect(html).toMatch(
      /<a href="\/browse\/BCFR-C0001" data-jira-link target="_blank" rel="noopener noreferrer">Jira<\/a>/,
    )
    expect(html).not.toMatch(/INC999/)
    expect(html).not.toMatch(/overlay-accept|Accept overlay/)
  })

  it('lists denominator ids as well as numerator ids in a members drawer', () => {
    const html = renderDrawer({
      open: true,
      kind: 'members',
      metric: {
        metricId: 'test-customer-defect-ratio',
        membership: {
          numeratorIds: ['fam-t1', 'chg-1'],
          denominatorIds: ['fam-c1', 'fam-c2'],
        },
      },
    })
    expect(html).toMatch(/Numerator/)
    expect(html).toMatch(/Denominator/)
    expect(html).toMatch(/fam-t1/)
    expect(html).toMatch(/chg-1/)
    expect(html).toMatch(/fam-c1/)
    expect(html).toMatch(/fam-c2/)
    expect(html).not.toMatch(/data-bucket-list/)
    expect(html).not.toMatch(/Acme Fixture Co|INC\d+|SN\d+/)
  })

  it('renders a finding investigation summary without names or causal wording', () => {
    const html = renderDrawer({
      open: true,
      kind: 'finding',
      finding: {
        familyId: 'fam-width',
        claimKind: 'association',
        uncertainty: { method: 'wilson-score', riskDifference: { lo: 10.2, hi: 40.1 } },
        counterexamples: {
          factorPresentNoEscape: ['chg-present-no-escape'],
          factorAbsentEscape: ['chg-absent-escape'],
        },
      },
    })
    expect(html).toMatch(/association/)
    expect(html).toMatch(/chg-present-no-escape/)
    expect(html).toMatch(/chg-absent-escape/)
    expect(html).not.toMatch(/caused|causal/i)
    expect(html).not.toMatch(/Acme Fixture Co|INC\d+|SN\d+/)
  })

  it('renders a prevention dossier drawer without accept or clearance controls', () => {
    const html = renderDrawer({
      open: true,
      kind: 'prevention',
      prevention: {
        actionId: 'prev-active',
        reviewKind: 'self-review',
        independentAudit: { satisfied: false, reason: 'self-review-not-independent-audit' },
        verification: { kind: 'detection-replay', status: 'unverified' },
        recommendation: {
          actionId: 'prev-active',
          decision: 'wait-for-evidence',
          unmetConditions: [{ code: 'verification-not-verified', detail: 'verification-not-verified' }],
          costs: { executionTime: null, falseAlarms: null, maintenance: null, reviewDelay: null },
          automaticReleaseClearance: false,
          completionIsNotBenefit: false,
          effectiveness: { label: 'not-evaluable', reason: 'completion-is-not-effectiveness' },
        },
      },
    })
    expect(html).toMatch(/wait-for-evidence|Wait for evidence/)
    expect(html).toMatch(/verification-not-verified/)
    expect(html).toMatch(/detection-replay/)
    expect(html).toMatch(/self-review/)
    expect(html).not.toMatch(/overlay-accept|Accept overlay|Clear release/)
    expect(html).not.toMatch(/Acme Fixture Co|INC\d+|SN\d+/)
  })

  it('renders a dash when affected customers text is empty', () => {
    const html = renderDrawer({
      open: true,
      issue: {
        key: 'BCFR-C0002',
        project: 'BCFR',
        created: '2026-01-01T00:00:00.000Z',
        statusCategory: 'done',
        affectedCustomersText: '',
        hasServiceNowCase: false,
        jiraUrl: '/browse/BCFR-C0002',
      },
    })
    expect(html).toMatch(/Affected Customers/)
    expect(html).toMatch(/data-has-service-now="no"/)
    expect(html).toMatch(/>No</)
  })
})

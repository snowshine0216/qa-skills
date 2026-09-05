import { describe, expect, it } from 'vitest'
import { renderDrawer } from '../../../static/render-drawer.mjs'

const row = {
  key: 'BCFR-C0001',
  defectRelease: 'Never',
  escalated: true,
  regression: false,
  rcaClass: null,
  deliverySurface: [],
  capability: [],
  statusCategory: 'new',
}

const customers = [
  { slug: 'acme fixture co', label: 'Acme Fixture Co', count: 2 },
  { slug: 'beta fixture', label: 'Beta Fixture', count: 1 },
]

describe('renderDrawer', () => {
  it('keeps Keys as the default view with no customer-name column', () => {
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
    expect(html).not.toMatch(/Acme Fixture Co|Beta Fixture/)
    expect(html).not.toMatch(/<th>Customer/)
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
        affectedCustomersText: 'Acme Fixture Co, Beta Fixture',
        hasServiceNowCase: true,
        jiraUrl: '/browse/BCFR-C0001',
      },
    })
    expect(html).toMatch(/Affected Customers/)
    expect(html).toMatch(/Acme Fixture Co, Beta Fixture/)
    expect(html).toMatch(/hasServiceNowCase/)
    expect(html).toMatch(/data-has-service-now="yes"/)
    expect(html).toMatch(/>Yes</)
    expect(html).toMatch(/href="\/browse\/BCFR-C0001"/)
    expect(html).not.toMatch(/INC999/)
    expect(html).not.toMatch(/overlay-accept|Accept overlay/)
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

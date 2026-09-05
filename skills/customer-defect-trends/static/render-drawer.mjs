import { escapeHtml } from './escape.mjs'
import { releaseLabel, tokensText } from './state.mjs'

const yesNo = (value) => (value ? 'Yes' : '—')
const caseYesNo = (value) => (value ? 'Yes' : 'No')

const bucketRow = (row) => {
  const status = row.statusCategory === 'done' ? 'done' : 'open'
  return `<tr data-bucket-row data-release="${escapeHtml(row.defectRelease)}" data-status="${status}">
    <td><button type="button" data-issue-key="${escapeHtml(row.key)}">${escapeHtml(row.key)}</button></td>
    <td>${escapeHtml(releaseLabel(row.defectRelease))}</td>
    <td>${yesNo(row.escalated)}</td>
    <td>${yesNo(row.regression)}</td>
    <td>${escapeHtml(row.rcaClass ?? '—')}</td>
    <td>${escapeHtml(tokensText(row.deliverySurface))}</td>
    <td>${escapeHtml(tokensText(row.capability))}</td>
    <td>${status === 'done' ? 'Done' : 'open'}</td>
  </tr>`
}

const keysTable = (rows) => `
  <table data-bucket-list>
    <thead>
      <tr>
        <th>Key</th>
        <th>Defect Release</th>
        <th>Escalated</th>
        <th>Regression</th>
        <th>RCA class</th>
        <th>Delivery surface</th>
        <th>Capability</th>
        <th>Done vs open</th>
      </tr>
    </thead>
    <tbody>${rows.map(bucketRow).join('')}</tbody>
  </table>
`

const customerRow = (customer) =>
  `<tr data-customer-row data-slug="${escapeHtml(customer.slug)}">
    <td>${escapeHtml(customer.label ?? customer.slug)}</td>
    <td class="n">${customer.count}</td>
  </tr>`

const customersBody = (drawer) => {
  if (drawer.reason === 'index-missing') {
    return '<p data-customer-empty>index-missing</p>'
  }
  const customers = drawer.customers ?? []
  if (customers.length === 0) return '<p data-customer-empty></p>'
  return `
    <table data-customer-list>
      <thead>
        <tr><th>Customer</th><th>Count</th></tr>
      </thead>
      <tbody>${customers.map(customerRow).join('')}</tbody>
    </table>
  `
}

const viewButton = (view, value, label) =>
  `<button type="button" data-drawer-view-choice="${value}" aria-pressed="${view === value}">${escapeHtml(label)}</button>`

const viewToggle = (view) => `
  <div class="split" data-drawer-view role="group" aria-label="Bucket view">
    ${viewButton(view, 'keys', 'Keys')}
    ${viewButton(view, 'customers', 'Customers')}
  </div>
`

const listHtml = (drawer) => {
  const view = drawer.view ?? 'keys'
  const body = view === 'customers' ? customersBody(drawer) : keysTable(drawer.rows ?? [])
  return `
    <button type="button" data-drawer-close>Close</button>
    <h2>Bucket list</h2>
    ${viewToggle(view)}
    ${body}
  `
}

const field = (label, value) =>
  `<div class="field"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`

const serviceNowField = (value) =>
  `<div class="field" data-has-service-now="${value ? 'yes' : 'no'}">
    <dt>hasServiceNowCase</dt>
    <dd>${caseYesNo(value)}</dd>
  </div>`

const detailHtml = (issue) => `
  <button type="button" data-drawer-back>Back to bucket list</button>
  <button type="button" data-drawer-close>Close</button>
  <div data-issue-detail>
    <h2 data-issue-key="${escapeHtml(issue.key)}">${escapeHtml(issue.key)}</h2>
    <p data-gist>${escapeHtml(issue.rcaGist ?? '—')}</p>
    <dl>
      ${field('Project', issue.project)}
      ${field('Issue Category', issue.issueCategory ?? '—')}
      ${field('created', issue.created)}
      ${field('firstToDoneAt', issue.firstToDoneAt ?? '—')}
      ${field('statusCategory', issue.statusCategory)}
      ${field('Affected Customers', issue.affectedCustomersText || '—')}
      ${serviceNowField(issue.hasServiceNowCase === true)}
    </dl>
    <p><a href="${escapeHtml(issue.jiraUrl)}" data-jira-link>Jira</a></p>
  </div>
`

const drawerBody = (drawer) => (
  drawer.issue ? detailHtml(drawer.issue) : listHtml(drawer)
)

export function renderDrawer(drawer) {
  const hidden = drawer.open ? '' : ' hidden'
  return `
    <aside data-drawer data-open="${drawer.open}" aria-label="Drill-down"${hidden}>
      ${drawer.open ? drawerBody(drawer) : ''}
    </aside>
  `
}

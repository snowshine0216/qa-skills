import { expect, it } from 'vitest'
import { buildNoProgressSourceFilter } from '../../../lib/view/noProgressSource.mjs'
import { buildNoProgressView } from '../../../lib/view/noProgress.mjs'
import { createNoProgressSnapshot } from '../../../lib/snapshot/schema.mjs'
import { projection, row } from '../../snapshot/fixtures.mjs'
import defaults from '../../../../config/jira-source.json' with { type: 'json' }

const snapshotOf = () => createNoProgressSnapshot({ projection: projection([
  row('BCVE-1', { labels: ['YATONG_q2', 'yaoli_Q4'] }), row('BCVE-2'),
]) })
it('uses configured query fields, policy and origin without accepting credentials or unsafe protocols', () => {
  const sourceConfig = { ...defaults, issueType: 'Custom "defect"', projects: [...defaults.projects, 'BCSA', 'QAC'],
    requiredFields: { ...defaults.requiredFields, affectedCustomers: { jqlName: 'cf[99999]' } } }
  const view = buildNoProgressView(snapshotOf(), {}, { sourceConfig, biPolicy: { issueTypes: ['Custom Story'] } })
  expect(view.sourceFilter.jql).toContain('cf[99999]')
  expect(view.sourceFilter.jql).toContain('QAC')
  expect(view.sourceFilter.jql).toContain('Custom Story')
  expect(view.sourceFilter.jql).not.toContain('cf[10355]')
  expect(view.qeSections[0].sourceFilter.jql).toContain('"YATONG_q2"')
  expect(view.qeSections[1].sourceFilter.jql).toContain('"yaoli_Q4"')
  for (const jiraUrl of ['javascript:alert(1)', 'https://token:secret@bad.test/browse/K-1', 'not a URL']) {
    const snapshot = { ...snapshotOf(), rows: [{ ...snapshotOf().rows[0], jiraUrl }] }
    expect(buildNoProgressSourceFilter(snapshot)).toMatchObject({ jiraUrl: null, reason: expect.stringContaining('unavailable') })
    expect(buildNoProgressSourceFilter(snapshot, null, { jiraBaseUrl: 'https://test-host.example/jira' }).jiraUrl)
      .toMatch(/^https:\/\/test-host.example\/issues\//)
  }
})
it('exposes an empty source scope with unavailable origin, never an empty or invented Jira link', () => {
  const source = buildNoProgressSourceFilter({ rows: [] })
  expect(source).toMatchObject({ kind: 'source-filter', jiraUrl: null, reason: expect.stringContaining('unavailable') })
  expect(source.jql).toContain('project = BI')
  expect(source.jql).not.toMatch(/key in|updated\s*<=/i)
})

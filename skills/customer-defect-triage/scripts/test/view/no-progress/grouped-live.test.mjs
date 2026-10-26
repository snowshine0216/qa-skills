import { expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { buildNoProgressView } from '../../../lib/view/noProgress.mjs'
import { createNoProgressSnapshot } from '../../../lib/snapshot/schema.mjs'
import { projection, row } from '../../snapshot/fixtures.mjs'
import { renderNoProgressGroups } from '../../../../static/no-progress-groups.mjs'
import { buildNoProgressCandidateJql } from '../../../lib/source/noProgressCandidates.mjs'
import { biOpenJql } from '../../../lib/biIntake/discovery.mjs'
import sourceConfig from '../../../../config/jira-source.json' with { type: 'json' }
import biPolicy from '../../../../config/bi-intake.json' with { type: 'json' }
import { LIVE_SOURCE_PROJECTS } from '../../../lib/source-scope.mjs'

const snapshotOf = () => createNoProgressSnapshot({ projection: projection([
  ...Array.from({ length: 76 }, (_, i) => row(`BCVE-${i + 1}`, { labels: ['yatong_Q3', ...(i === 0 ? ['yaoli_q4'] : [])] })),
  row('BCVE-98', { labels: ['xuyin_Q1'] }), row('BCVE-99'),
]) })
const viewOf = (filters = {}) => buildNoProgressView(snapshotOf(), filters)

it('defaults to all open processor sections and ignores obsolete selection and pages without mutating snapshots', () => {
  const snapshot = snapshotOf(), before = JSON.stringify(snapshot)
  for (const filters of [{}, { groupBy: 'assignee', responsibleQe: 'missing', page: '4' }, { processorQe: 'absent', page: '2' }]) {
    const view = buildNoProgressView(snapshot, filters)
    expect(view.groupBy).toBe('processor')
    expect(view.qeSections.map(g => g.displayName)).toEqual(['yatong', 'yaolli', 'xuyin', 'No recognized QE label'])
    expect(view.qeSections[0].rows).toHaveLength(76)
    expect(view.qeSections.every(g => g.expanded)).toBe(true)
    expect(view).toMatchObject({ totalCount: 78, matchingCount: 78, membershipCount: 79, namedQeCount: 3, unlabelledCount: 1 })
    expect(view.allMatchingRows).toHaveLength(78)
  }
  expect(JSON.stringify(snapshot)).toBe(before)
})

it('uses actual live source builders and vocabulary, with unchanged search scope and deduplicated counts', () => {
  const view = viewOf(), searched = viewOf({ q: 'BCVE-1' })
  const stripOrder = jql => jql.replace(/ ORDER BY .*$/i, '')
  const expectedBase = `(${stripOrder(buildNoProgressCandidateJql({ ...sourceConfig, projects: LIVE_SOURCE_PROJECTS }))}) OR (${stripOrder(biOpenJql(biPolicy, sourceConfig))})`
  expect(view.sourceFilter.jql).toBe(`(${expectedBase}) ORDER BY updated ASC, key ASC`)
  expect(view.sourceFilter).toMatchObject({ kind: 'source-filter', jiraUrl: expect.stringContaining('https://jira.example.test/issues/') })
  expect(searched.sourceFilter.jql).toBe(view.sourceFilter.jql)
  expect(searched.qeSections[0].sourceFilter.jql).toBe(view.qeSections[0].sourceFilter.jql)
  expect(view.qeSections[0].sourceFilter.jql).toContain('labels IN (')
  for (const label of ['yatong_Q1', 'yatong_Q4', 'yatong_q4']) expect(view.qeSections[0].sourceFilter.jql).toContain(`"${label}"`)
  const unlabelled = view.qeSections.at(-1).sourceFilter.jql
  expect(unlabelled).toContain('labels IS EMPTY OR labels NOT IN (')
  for (const label of ['yaoli_Q4', 'yaoli_q4', 'yaolli_q4', 'xuyin_Q4']) expect(unlabelled).toContain(`"${label}"`)
  expect(view.sourceFilter.jql).not.toMatch(/key in|updated\s*<=/i)
  expect(searched.matchingCount).toBeLessThan(view.matchingCount)
})

it('keeps legacy rows in an explicit unknown section, distinct from known unlabelled', () => {
  const snapshot = snapshotOf()
  const { labelProcessors, ...unknown } = snapshot.rows[0]
  const view = buildNoProgressView({ ...snapshot, rows: [unknown, snapshot.rows.at(-1)] })
  expect(view.qeSections.map(g => g.groupId)).toEqual(['unknown', 'unlabelled'])
  expect(view.qeSections[0].rows).toEqual([unknown])
  expect(view.qeSections[0].sourceFilter).toMatchObject({ jql: '', jiraUrl: null, reason: expect.stringMatching(/unknown/i) })
  expect(view).toMatchObject({ processorEvidenceAvailable: false, totalCount: 2, unknownCount: 1, unlabelledCount: 1 })
})

it('renders prototype hierarchy with full tables, mobile cards, truthful queries and no obsolete controls', () => {
  const view = viewOf()
  const document = new JSDOM(renderNoProgressGroups(view, { view: 'no-progress' })).window.document
  expect(document.querySelector('h1').textContent).toBe('Defects by QE')
  expect(document.querySelectorAll('.qe-section')).toHaveLength(4)
  expect(document.querySelector('.qe-section tbody').children).toHaveLength(76)
  expect(document.querySelector('.qe-section .mobile-rows').children).toHaveLength(76)
  expect(document.querySelectorAll('.np-all, .np-pages, [data-group-owner], [aria-label="Group by"]')).toHaveLength(0)
  expect(document.querySelectorAll('.jump-chip')).toHaveLength(4)
  expect(document.querySelector('[data-search-status]').textContent).toContain('79 QE memberships across 78 unique issues')
  expect(document.body.textContent).toContain('BI classification')
  expect(document.body.textContent).not.toMatch(/Design preview|key in/i)
  expect(document.querySelectorAll('textarea[readonly]')).toHaveLength(5)
})

it('derives a 57 unique / 58 membership cohort with nine named QEs and 35 known unlabelled rows', () => {
  const labels = [
    ['yatong_Q3', 'yaoli_Q1'], ['yatong_Q3'],
    ...Array.from({ length: 5 }, () => ['yaoli_Q2']),
    ...[['bxu_Q3', 3], ['miyan_Q3', 2], ['nwang_Q3', 1], ['pchen_Q3', 1],
      ['sxiong_Q3', 4], ['xuezhang_Q3', 2], ['xuyin_Q3', 2]].flatMap(([label, count]) => Array.from({ length: count }, () => [label])),
    ...Array.from({ length: 35 }, () => []),
  ]
  const snapshot = createNoProgressSnapshot({ projection: projection(labels.map((labels, i) => row(`BCVE-${i}`, { labels }))) })
  expect(buildNoProgressView(snapshot)).toMatchObject({ totalCount: 57, matchingCount: 57,
    membershipCount: 58, namedQeCount: 9, unlabelledCount: 35 })
})

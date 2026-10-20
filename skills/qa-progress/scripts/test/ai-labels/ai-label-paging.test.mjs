import { afterEach, expect, test } from 'vitest'
import { DAY1 } from '../confirm/fixtures/confirm-space.mjs'
import { PERIOD_START } from '../collection/fixtures/workspace.mjs'
import { aiClosesJql, labelled } from '../rtt/fixtures/ai-close-package.mjs'
import { definitionsFor } from '../../lib/sources/definitions.mjs'
import { readSearch } from '../../lib/sources/search.mjs'
import { AI_LABEL_SOURCES, WINDOW_BOUND, aiLabelPackage, aiLabelSpace, storedAiLabelIssue } from './fixtures/ai-label-package.mjs'

// T13-10 (addendum A1 §3 "paged 100", amendment R13.6-R13.7).
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))

// A Jira search transport that answers two pages and keeps every request body it was sent.
function recordingJira() {
  const bodies = []
  const pages = [{ issues: [{ id: '1', key: 'SYN-1' }], nextPageToken: 'page-2' }, { issues: [{ id: '2', key: 'SYN-2' }] }]
  const request = async (_config, _method, _path, body) => { bodies.push(body); return pages[bodies.length - 1] }
  return { bodies, request }
}
const DEFINITION = { query: 'project = SYN ORDER BY created ASC', fields: ['labels'] }

test('T13-10 R13.6 both AI-label sources define pageSize 100; no other source defines one', () => {
  expect(definitionsFor(AI_LABEL_SOURCES).map(definition => definition.pageSize)).toEqual([100, 100])
  const others = definitionsFor([{ sourceId: 'customer-rca' }, { sourceId: 'feature-obligations', releases: ['26.10'] },
    { sourceId: 'automation-prs' }, { sourceId: 'ai-closes' }, { sourceId: 'ai-close-candidates' }])
  expect(others.map(definition => [definition.sourceId, definition.pageSize])).toEqual([['customer-rca', undefined],
    ['feature-obligations', undefined], ['automation-prs', undefined], ['ai-closes', undefined], ['ai-close-candidates', undefined]])
})

test('T13-10 R13.6 a definition with pageSize sends it as maxResults on every page', async () => {
  const jira = recordingJira()
  expect(await readSearch({ ...DEFINITION, pageSize: 100 }, jira.request)).toMatchObject({ status: 'complete', issues: [{ key: 'SYN-1' }, { key: 'SYN-2' }] })
  expect(jira.bodies).toEqual([{ jql: DEFINITION.query, fields: ['labels'], maxResults: 100 },
    { jql: DEFINITION.query, fields: ['labels'], maxResults: 100, nextPageToken: 'page-2' }])
})

test('T13-10 R13.6 a definition without pageSize sends exactly the earlier request bodies', async () => {
  const jira = recordingJira()
  await readSearch(DEFINITION, jira.request)
  expect(jira.bodies).toEqual([{ jql: DEFINITION.query, fields: ['labels'] }, { jql: DEFINITION.query, fields: ['labels'], nextPageToken: 'page-2' }])
  expect(jira.bodies.every(body => !Object.hasOwn(body, 'maxResults'))).toBe(true)
})

test('T13-10 R13.7 one collect bounds ai-labels, ai-label-candidates and ai-closes at the tracking start 2026-10-01T00:00+08:00; ' +
  'an AI close is not an ai-label-issue', async () => {
  const space = aiLabelSpace()
  spaces.push(space)
  expect(PERIOD_START).toBe('2026-10-01T00:00:00+08:00')
  const sources = [...AI_LABEL_SOURCES, { sourceId: 'ai-closes' }]
  const aiClose = labelled(91001, 'SYN-101', { resolved: '2026-10-20T08:32:00.000+0800' })
  const labelPackage = aiLabelPackage()
  const sourcePackage = { ...labelPackage, search: [...labelPackage.search, { jql: aiClosesJql(WINDOW_BOUND), pages: [{ token: null, response: { issues: [aiClose] } }] }] }
  expect(await space.collectAiLabels(DAY1, sourcePackage, sources)).toMatchObject({ exitCode: 0, disposition: 'complete' })
  const queries = (await space.status({ sources, asOf: DAY1, views: [] })).inventories.map(inventory => inventory.receipt.definition.query)
  expect(WINDOW_BOUND).toBe('2026-09-30 12:00')
  expect(queries.map(query => query.match(/(?:created|resolved) >= "([^"]+)"/)[1])).toEqual([WINDOW_BOUND, WINDOW_BOUND, WINDOW_BOUND])
  expect(await storedAiLabelIssue(space, 'SYN-101')).toBeNull()
  expect((await space.aiLabelsView(DAY1)).rows).toHaveLength(15)
})

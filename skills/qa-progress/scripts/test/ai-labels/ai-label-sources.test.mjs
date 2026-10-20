import { readFileSync } from 'node:fs'
import { afterEach, expect, test } from 'vitest'
import { DAY1 } from '../confirm/fixtures/confirm-space.mjs'
import { isAiInvolved } from '../../lib/ai-labels/project.mjs'
import { AI_LABEL_SOURCES, OCT20_LABELLED, OCT20_UNLABELLED, WINDOW_BOUND, aiLabelCandidatesJql, aiLabelPackage, aiLabelSpace,
  aiLabelsJql, jiraIssue } from './fixtures/ai-label-package.mjs'

// T13-10 (addendum A1 §2-§3, D19-D27, Def-1..5): the read-only Jira sources `ai-labels` (label query) and
// `ai-label-candidates` (miss check) over the full window from periodStart, written as New York wall time.
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = aiLabelSpace(); spaces.push(space); return space }

const inventoryOf = (status, sourceId) => status.inventories.find(item => item.sourceId === sourceId)
const membersOf = async (space, sourceId) => inventoryOf(await space.aiLabelStatus(DAY1), sourceId).members
const memberFacts = member => [member.key, member.signal, member.aiLabels, member.reporterIsOwner, member.q4Tracked]

test('T13-10 the JQL strings match addendum §3 exactly, bound to the tracking start as New York wall time', async () => {
  const space = open()
  expect(await space.collectAiLabels(DAY1, aiLabelPackage())).toMatchObject({ exitCode: 0, disposition: 'complete' })
  const status = await space.aiLabelStatus(DAY1)
  expect(inventoryOf(status, 'ai-labels').receipt.definition.query).toBe(
    'labels in (ai-discovered, ai-filed, ai-assisted, ai-fix-confirmation, ai-escaped) ' +
    'AND created >= "2026-09-30 12:00" ORDER BY created ASC')
  expect(inventoryOf(status, 'ai-label-candidates').receipt.definition.query).toBe(
    '((reporter = 5c6689ca27daf22edc5dc5be AND issuetype = Defect) OR labels = xuyin_q4_2026) ' +
    'AND created >= "2026-09-30 12:00" ' +
    'AND (labels IS EMPTY OR labels not in (ai-discovered, ai-filed, ai-assisted, ai-fix-confirmation, ai-escaped)) ' +
    'ORDER BY created ASC')
  expect([aiLabelsJql(WINDOW_BOUND), aiLabelCandidatesJql(WINDOW_BOUND)])
    .toEqual(AI_LABEL_SOURCES.map(({ sourceId }) => inventoryOf(status, sourceId).receipt.definition.query))
})

test('T13-10 the 10-20 package gives 9 labelled and 6 unlabelled members; AI labels are stored lowercase, other labels dropped', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, aiLabelPackage())
  const labelled = await membersOf(space, 'ai-labels')
  expect(labelled.map(memberFacts)).toEqual([
    ['SYN-401', 'label', ['ai-discovered', 'ai-filed'], true, false],
    ['SYN-402', 'label', ['ai-discovered'], true, false],
    ['SYN-403', 'label', ['ai-discovered', 'ai-assisted'], true, false],
    ['SYN-404', 'label', ['ai-discovered'], true, false],
    ['SYN-405', 'label', ['ai-discovered'], true, true],
    ['SYN-406', 'label', ['ai-filed'], true, false],
    ['SYN-407', 'label', ['ai-filed', 'ai-assisted'], false, false],
    ['SYN-408', 'label', ['ai-assisted'], false, false],
    ['SYN-409', 'label', ['ai-assisted'], true, false]])
  const perLabel = label => labelled.filter(member => member.aiLabels.includes(label)).length
  expect(['ai-discovered', 'ai-filed', 'ai-assisted', 'ai-fix-confirmation', 'ai-escaped'].map(perLabel)).toEqual([5, 3, 4, 0, 0])
  expect((await membersOf(space, 'ai-label-candidates')).map(memberFacts)).toEqual([
    ['SYN-501', 'miss-scan', [], true, false],
    ['SYN-502', 'miss-scan', [], false, true],
    ['SYN-503', 'miss-scan', [], false, true],
    ['SYN-504', 'miss-scan', [], true, false],
    ['SYN-505', 'miss-scan', [], true, true],
    ['SYN-506', 'miss-scan', [], true, false]])
})

test('T13-10 members keep project, issuetype and createdAt converted to UTC+8; a key returned twice is one member', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, aiLabelPackage({ labelledPages: [OCT20_LABELLED.slice(0, 8), [OCT20_LABELLED[7], OCT20_LABELLED[8]]] }))
  const labelled = await membersOf(space, 'ai-labels')
  expect(labelled).toHaveLength(9)
  expect(labelled.at(-1)).toMatchObject({ key: 'SYN-409', project: 'SYN', issuetype: 'Defect', createdAt: '2026-10-20T10:30:00+08:00' })
  expect((await membersOf(space, 'ai-label-candidates')).find(member => member.key === 'SYN-503'))
    .toMatchObject({ issuetype: 'Story', createdAt: '2026-10-13T09:00:00+08:00' })
})

test('T13-10 ai-escaped is fetched by the label source but kept out of the AI-involved (M12) union', async () => {
  const space = open()
  const escapedOnly = jiraIssue(95101, 'SYN-601', { created: '2026-10-18T10:00:00.000+0800', labels: ['AI-Escaped'] })
  const escapedAndFound = jiraIssue(95102, 'SYN-602', { created: '2026-10-18T11:00:00.000+0800', labels: ['ai-escaped', 'ai-discovered'] })
  const fixConfirmation = jiraIssue(95103, 'SYN-603', { created: '2026-10-18T12:00:00.000+0800', labels: ['ai-fix-confirmation'] })
  await space.collectAiLabels(DAY1, aiLabelPackage({ labelled: [escapedOnly, escapedAndFound, fixConfirmation], candidates: [] }))
  const labelled = await membersOf(space, 'ai-labels')
  expect(labelled.map(member => [member.key, member.aiLabels, isAiInvolved(member.aiLabels)])).toEqual([
    ['SYN-601', ['ai-escaped'], false],
    ['SYN-602', ['ai-discovered', 'ai-escaped'], true],
    ['SYN-603', ['ai-fix-confirmation'], true]])
  expect(['ai-discovered', 'ai-filed', 'ai-assisted', 'ai-fix-confirmation'].every(label => isAiInvolved([label]))).toBe(true)
  expect(isAiInvolved([])).toBe(false)
})

test('T13-10 the sources are search-only (no changelog read) and no Jira write path exists in the modules', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, aiLabelPackage())
  const status = await space.aiLabelStatus(DAY1)
  for (const { sourceId } of AI_LABEL_SOURCES) {
    expect(inventoryOf(status, sourceId).receipt.history).toEqual({ status: 'not-required', issues: [] })
    expect(inventoryOf(status, sourceId).receipt.definition.fieldsRequested).toEqual(['labels', 'issuetype', 'created', 'project', 'reporter'])
  }
  for (const path of ['../../lib/ai-labels/project.mjs', '../../lib/ai-labels/sources.mjs', '../../lib/inventory/ai-label.mjs']) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8')
    expect(source, path).not.toMatch(/jira\/client|jiraRequest|adapters\.mjs|'(?:PUT|POST|DELETE)'|transitions|\/rest\/api/)
  }
  // The search reader may take only the paged search from the Jira client, and names no write verb or endpoint itself.
  const search = readFileSync(new URL('../../lib/sources/search.mjs', import.meta.url), 'utf8')
  expect(search.match(/import \{([^}]*)\} from '[^']*jira\/client\.mjs'/)[1].trim()).toBe('searchJqlPages')
  expect(search).not.toMatch(/jiraRequest|adapters\.mjs|'(?:PUT|POST|DELETE)'|transitions|\/rest\/api/)
})

test('T13-10 only the reporter flag is kept from the reporter field, never the account itself', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, aiLabelPackage())
  const members = [...await membersOf(space, 'ai-labels'), ...await membersOf(space, 'ai-label-candidates')]
  expect(members).toHaveLength(OCT20_LABELLED.length + OCT20_UNLABELLED.length)
  for (const member of members) {
    expect(member).not.toHaveProperty('reporter')
    expect(JSON.stringify(member)).not.toMatch(/synthetic-reporter-account|5c6689ca27daf22edc5dc5be/)
  }
})

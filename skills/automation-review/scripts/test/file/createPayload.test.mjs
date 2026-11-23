// The REST create payload of `run.sh file` (POST /rest/api/3/issue through create-jira.sh), pure.
import { describe, expect, it } from 'vitest'
import { markdownToAdf } from '../../../../../lib/jira/adf.mjs'
import { createPayload } from '../../lib/file/createPayload.mjs'
import { withLoginParagraph } from '../../lib/file/login.mjs'

const BCIN = { project: 'BCIN', issueType: 'Defect', components: [], priority: 'Low', assignee: null, labels: ['ai-discovered'] }
const CUSTOM = { customfield_10040: { value: 'Yes' }, customfield_10422: { name: '26.12' }, customfield_10044: '11.6.1200.01647' }
const DESCRIPTION = 'The File menu lists no Close item.\n\n## Steps to reproduce\n1. Open\n2. Click File'

describe('createPayload', () => {
  it('BCIN Defect: project, type, summary, ADF description, priority, labels and the custom fields by id', () => {
    expect(createPayload({ fields: BCIN, summary: 'S', description: DESCRIPTION, custom: CUSTOM })).toEqual({
      fields: {
        project: { key: 'BCIN' }, issuetype: { name: 'Defect' }, summary: 'S', description: markdownToAdf(DESCRIPTION),
        priority: { name: 'Low' }, labels: ['ai-discovered'],
        customfield_10040: { value: 'Yes' }, customfield_10422: { name: '26.12' }, customfield_10044: '11.6.1200.01647',
      },
    })
  })

  it('components as [{ name }] and the assignee as { accountId } when set', () => {
    const fields = { ...BCIN, components: ['Report Editor', 'Library'], priority: null }
    const out = createPayload({ fields, summary: 'S', description: 'D', custom: {}, accountId: '5b10a2844c20165700ede21g' })
    expect(out.fields.components).toEqual([{ name: 'Report Editor' }, { name: 'Library' }])
    expect(out.fields.assignee).toEqual({ accountId: '5b10a2844c20165700ede21g' })
    expect(out.fields).not.toHaveProperty('priority')
  })

  it('no priority, components, assignee or custom fields: none sent; the inputs are not mutated', () => {
    const fields = Object.freeze({ ...BCIN, priority: null, labels: Object.freeze(['ai-discovered']) })
    const out = createPayload({ fields, summary: 'S', description: 'D', custom: Object.freeze({}) })
    expect(Object.keys(out.fields)).toEqual(['project', 'issuetype', 'summary', 'description', 'labels'])
  })

  it('a login line (L1): the ADF description carries it as one literal paragraph under Environment', () => {
    const description = 'D\n\n## Environment\nChrome\n\n## Evidence\nTest case: TC1 (Job)'
    const out = createPayload({ fields: BCIN, summary: 'S', description, login: 'Login: u / p*w' })
    expect(out.fields.description).toEqual(withLoginParagraph(markdownToAdf(description), 'Login: u / p*w'))
    expect(createPayload({ fields: BCIN, summary: 'S', description }).fields.description).toEqual(markdownToAdf(description))
  })
})

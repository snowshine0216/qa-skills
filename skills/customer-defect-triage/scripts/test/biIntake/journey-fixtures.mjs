import { readFile } from 'node:fs/promises'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness, fields } from './fixtures.mjs'

export const CSS = '557058:f1aadaf6-0464-4c4b-918e-d2527198eb40'
export const QE = '557058:65fbcfd5-7a9a-49f4-998d-298bfa908a5b'
export const humanComment = { id: 'qe-work', created: '2026-10-10T05:30:00.000Z',
  author: { accountId: QE, displayName: 'lizhu', accountType: 'atlassian' },
  body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'Investigated the customer request; confirmed current behavior.' },
  ] }] },
}

// Mutable fixture data represents the external Jira boundary, not module state.
export async function customerJourney(type) {
  const source = bundle('BI-1', { issuetype: { name: type }, components: [],
    summary: 'Library filters responsive backend request <at>CSS</at> @QE',
    description: 'Customer request for Library. No confirmed ownership yet.',
    assignee: { accountId: CSS, displayName: 'Xiaoning Cui' },
  })
  const internal = bundle('BI-99', { issuetype: { name: 'Story' }, [fields.affectedCustomers.fieldId]: '' })
  const legacy = bundle('BCFR-1')
  const h = await harness([source, legacy, internal])
  let hour = 2
  let fail = false
  const post = h.options.clients.postAdaptiveCard
  const clients = { postAdaptiveCard: async (...args) => {
    if (fail && JSON.stringify(args).includes('BI-1')) throw new Error('503 fixture transient')
    await post(...args)
  } }
  const refresh = async (patch = {}, { deliveryFailure = false, comments } = {}) => {
    hour += 1
    source.issue.fields = { ...source.issue.fields, ...patch }
    if (comments) source.comments = comments
    fail = deliveryFailure
    const now = `2026-10-10T${String(hour).padStart(2, '0')}:00:00.000Z`
    const result = await refreshHour({ ...h.options, clients, now,
      runId: `run-2026-10-10T${String(hour).padStart(2, '0')}` })
    return { ...result, projection: JSON.parse(await readFile(result.projectionPath, 'utf8')) }
  }
  return { h, refresh }
}

export const managed = { components: [{ name: 'BCFR' }], customfield_team: undefined, customfield_project: undefined }
export const outside = { components: [], customfield_project: { value: 'EXTERNAL' }, customfield_team: undefined }
export const unclear = { components: [], customfield_team: undefined, customfield_project: undefined }
export const closed = { status: { name: 'Closed', statusCategory: { key: 'done' } } }
export const open = { status: { name: 'Open', statusCategory: { key: 'new' } } }

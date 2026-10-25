import { definitionsFor, withRunQuery } from '../../../lib/sources/definitions.mjs'
import { dailyDefinitions } from '../../../lib/daily/definitions.mjs'
import { request } from './space.mjs'
import { operationProcess } from './cli.mjs'
export const NOW = '2026-10-25T10:00:00.500Z'
export const WINDOW = { start: '2026-10-24T10:00:00.500Z', end: NOW }
export const SOURCES = [{ sourceId: 'ai-label-candidates' }, { sourceId: 'ai-close-candidates' }]
export const dailyRequest = runId => request({ now: NOW, runId, sources: SOURCES })
const issue = (time, index) => ({ id: String(index + 1), key: `SYN-${index + 1}`, fields: {
  labels: [], created: time, resolutiondate: time, project: { key: 'SYN' }, issuetype: { name: 'Defect' },
  reporter: { accountId: '5c6689ca27daf22edc5dc5be' }, status: { name: 'Done' }, resolution: { name: 'Fixed' },
} })
export function sourcePackage(mode, fraction) {
  const times = [`2026-10-25T09:00:00.${fraction}Z`, NOW, WINDOW.start]
  const definitions = mode === 'daily' ? dailyDefinitions(SOURCES, WINDOW) : definitionsFor(SOURCES)
    .map(definition => withRunQuery(definition, { periodStart: WINDOW.start, cursor: null }))
  return { schema: 'qa-progress-source-package/v1', search: definitions.map(({ query }) => ({ jql: query,
    pages: [{ token: null, response: { issues: times.map(issue) } }],
  })) }
}
export const collectGeneral = (s, fraction) => operationProcess(s, 'collect', {
  now: NOW, periodStart: WINDOW.start, actor: 'fixture', principal: 'fixture', sources: SOURCES,
}, sourcePackage('general', fraction))
export const batchGeneral = s => operationProcess(s, 'confirm-batch', { now: NOW, actor: 'fixture' })
export function answer(s, batchId, itemNo, values) {
  return operationProcess(s, 'confirm', { now: NOW, actor: 'fixture', reviewer: 'fixture-owner', sourceRef: 'chat:fixture',
    answers: [{ batchId, itemNo, values }],
  })
}

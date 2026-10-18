import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { assertAttribution } from './contract.mjs'
import { assertClassification, assertLink } from './pull-request-facts.mjs'

// Maps each supplied backfill record to its store request and index family.
const opaque = (prefix, identity) => `${prefix}-${digestValue(identity).slice(0, 40)}`
export const classificationRecordId = (repository, number) => opaque('qp-prclass', `${repository}#${number}`)
const payloadOf = record => ({ schema: 'qa-progress/v1', ...record })

const PLANNERS = {
  'issue-attribution': record => {
    const valid = assertAttribution(record)
    return { index: 'findings', id: opaque('qp-finding', valid.findingId), kind: 'qa-progress-attribution',
      sourceKey: `finding:${valid.findingId}`, payload: payloadOf(valid) }
  },
  'pr-classification': record => {
    const valid = assertClassification(record)
    return { index: 'pr-classifications', id: classificationRecordId(valid.repository, valid.number),
      kind: 'qa-progress-pr-classification', sourceKey: `pr-classification:${digestValue(valid)}`, payload: payloadOf(valid) }
  },
  'pr-link': record => {
    const valid = assertLink(record)
    return { index: 'pr-links', id: opaque('qp-prlink', valid), kind: 'qa-progress-pr-link',
      sourceKey: `pr-link:${digestValue(valid)}`, payload: payloadOf(valid) }
  },
}

export function planBackfill(records) {
  if (!Array.isArray(records) || records.length === 0) throw new Error('INVALID_RECORD')
  return records.map(record => {
    const plan = PLANNERS[record?.type]
    if (!plan) throw new Error('INVALID_RECORD')
    return plan(record)
  })
}

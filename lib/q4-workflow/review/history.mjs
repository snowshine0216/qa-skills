import { actualInstant } from './contract.mjs'

export function selectHistory(saved, { revision, cutoff } = {}) {
  if (revision && cutoff) throw new Error('INVALID_CONTRACT')
  if (cutoff && !actualInstant(cutoff)) throw new Error('INVALID_CONTRACT')
  const index = saved.history.findIndex(record => record.revisionId === saved.revisionId)
  const records = saved.history.slice(0, index + 1)
  if (!cutoff) return records
  const boundary = records.findIndex(record => Date.parse(record.recordedAt) > Date.parse(cutoff))
  if (boundary === -1) return records
  if (records.slice(boundary).some(record => Date.parse(record.recordedAt) <= Date.parse(cutoff))) {
    throw new Error('INVALID_AS_OF_ORDER')
  }
  if (!boundary) throw new Error('REVISION_NOT_FOUND')
  return records.slice(0, boundary)
}

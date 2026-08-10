import { createHash } from 'node:crypto'

const corruption = () => { throw new Error('CAMPAIGN_JOURNAL: complete journal record is corrupt') }
const canonicalize = value => {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).toSorted().map(key => [key, canonicalize(value[key])]))
}
const canonicalJson = value => JSON.stringify(canonicalize(value))
const digest = value => createHash('sha256').update(canonicalJson(value)).digest('hex')
const withoutDigest = ({ record_digest: _recordDigest, ...event }) => event
const byteLength = value => Buffer.byteLength(value, 'utf8')
const parseCompleteLine = line => {
  try {
    const record = JSON.parse(line)
    if (!record || typeof record !== 'object' || typeof record.record_digest !== 'string' || record.record_digest !== digest(withoutDigest(record))) corruption()
    return canonicalize(withoutDigest(record))
  } catch (error) {
    if (error.message === 'CAMPAIGN_JOURNAL: complete journal record is corrupt') throw error
    corruption()
  }
}

export const frameJournalEvent = event => {
  const canonical = canonicalize(event)
  return `${canonicalJson({ ...canonical, record_digest: digest(canonical) })}\n`
}

export const parseJournal = bytes => {
  const text = Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes ?? '')
  const complete = text.endsWith('\n') ? text.slice(0, -1).split('\n') : text.split('\n').slice(0, -1)
  const events = complete.map(parseCompleteLine)
  const validText = complete.length === 0 ? '' : `${complete.join('\n')}\n`
  return Object.freeze({ events: Object.freeze(events), validByteLength: byteLength(validText), incompleteTail: !text.endsWith('\n') && text.length > 0 })
}

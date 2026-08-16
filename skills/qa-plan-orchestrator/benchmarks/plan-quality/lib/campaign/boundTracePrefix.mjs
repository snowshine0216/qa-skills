import { createHash } from 'node:crypto'

const SHA = /^[0-9a-f]{64}$/
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const withoutTimestamp = row => {
  const { ts: _timestamp, ...stable } = row
  return JSON.stringify(stable)
}
const replayOnly = row => (
  row?.kind === 'invocation'
    && row.stage === 'phase0'
    && row.entry === 'frozenEvidence/phaseAdapters.mjs'
) || (
  row?.kind === 'llm'
    && row.stage === 'phase7'
    && row.lifecycle === 'completed'
    && row.agent_id === 'improvement-suggester'
    && /^phase7::\d+::improvement-suggester::improvement_suggestions\.md$/.test(row.call_id ?? '')
)
const jsonLines = bytes => Buffer.from(bytes).toString('utf8').trimEnd().split('\n').filter(Boolean).map(line => JSON.parse(line))

const matchingPrefixEnd = ({ bytes, digest }) => {
  const rolling = createHash('sha256'); let start = 0
  for (let index = 0; index < bytes.length; index += 1) {
    if (bytes[index] !== 10) continue
    rolling.update(bytes.subarray(start, index + 1)); start = index + 1
    if (rolling.copy().digest('hex') === digest) return index + 1
  }
  if (start < bytes.length) {
    rolling.update(bytes.subarray(start))
    if (rolling.digest('hex') === digest) return bytes.length
  }
  return -1
}

export const boundTracePrefix = ({ bytes: value, digest }) => {
  const bytes = Buffer.from(value)
  if (!SHA.test(digest ?? '')) return null
  if (sha(bytes) === digest) return Object.freeze({ bytes, appended: 0 })
  const prefixEnd = matchingPrefixEnd({ bytes, digest })
  if (prefixEnd < 0 || bytes.at(-1) !== 10) return null
  try {
    const prefix = jsonLines(bytes.subarray(0, prefixEnd)); const suffix = jsonLines(bytes.subarray(prefixEnd))
    const prior = new Set(prefix.map(withoutTimestamp))
    if (suffix.length === 0 || suffix.some(row => !replayOnly(row) || !prior.has(withoutTimestamp(row)))) return null
    return Object.freeze({ bytes: bytes.subarray(0, prefixEnd), appended: suffix.length })
  } catch {
    return null
  }
}

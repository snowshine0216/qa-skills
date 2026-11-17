// Which answers need the ai-missed label written to Jira, and the log record of each write
// (SPEC-stage-3 §4). Pure. Keys come only from server-derived corrections, live queue items and
// ledger rows in the escape population (metrics/escape.mjs), never from the request body.
import { inEscapePopulation } from '../metrics/escape.mjs'

export const LABEL = 'ai-missed'
export const RETRY_KIND = 'escape-label-retry'
export const RETRY_ANSWER = 'retry'

const DEFECT = 'defect:'
const keyOf = (rowId) => rowId.slice(DEFECT.length)
const confirms = (c) => c.field === 'facts.escapeState' && c.to === 'confirmed' && typeof c.rowId === 'string' && c.rowId.startsWith(DEFECT)
const unlabelled = (rows, rowId) => rows.some((r) => r.id === rowId && inEscapePopulation(r) && r.facts.escapeLabelInJira !== true)
const unique = (keys) => [...new Set(keys)]

// New corrections that confirm an escape on a defect not yet labelled in Jira → its key.
export const keysToLabel = ({ rows, corrections }) =>
  unique(corrections.filter((c) => confirms(c) && unlabelled(rows, c.rowId)).map((c) => keyOf(c.rowId)))

const retryKeys = ({ items, answer }) =>
  answer === RETRY_ANSWER ? items.filter((i) => i.kind === RETRY_KIND).map((i) => keyOf(i.rowId)) : []

// Every key one answer must write: confirmations plus Retry answers, each once.
export const labelKeys = ({ rows, corrections, items, answer }) =>
  unique([...keysToLabel({ rows, corrections }), ...retryKeys({ items, answer })])

export const writeRecord = ({ key, result, at }) => ({ at, key, label: LABEL, ok: result.ok === true, code: result.ok === true ? null : (result.code ?? 'UNKNOWN') })

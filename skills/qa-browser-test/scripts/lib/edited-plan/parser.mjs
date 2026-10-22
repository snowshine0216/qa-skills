import { createHash } from 'node:crypto'

const HEADING = /^###\s+([^\s—]+)(?:\s+—\s+(.+))?\s*$/
const ANCHOR = /^\s*<!--\s*unit:\s*([^\s]+)\s*-->\s*$/
const FENCE = /^\s*(```+|~~~+)/
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

export const digestText = (text) => createHash('sha256').update(text).digest('hex')

function headingStarts(lines) {
  return lines.reduce((state, line, index) => {
    const fenceMatch = line.match(FENCE)
    if (fenceMatch) return { ...state, fence: state.fence ? null : fenceMatch[1][0] }
    if (state.fence) return state
    const anchor = line.match(ANCHOR)
    if (anchor) return { ...state, anchorId: anchor[1] }
    const heading = line.match(HEADING)
    if (!heading) return state
    const headingId = heading[1]
    if (!SAFE_ID.test(headingId) || headingId === '.' || headingId === '..') {
      throw new Error(`EDITED_PLAN_UNIT_ID_INVALID: ${headingId}`)
    }
    return { ...state, anchorId: null,
      starts: [...state.starts, { index, id: headingId, anchorId: state.anchorId, title: heading[2] ?? '' }] }
  }, { starts: [], fence: null, anchorId: null }).starts
}

function checklist(section) {
  return section.split('\n')
    .map((line) => line.match(/^\s*(?:[-*]|\d+[.)])\s+(?:\[[ xX]\]\s*)?(.+?)\s*$/)?.[1])
    .filter(Boolean)
}

function namedSection(body, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = body.match(new RegExp(`\\*\\*${escaped}:\\*\\*\\s*\\n([\\s\\S]*?)(?=\\n\\*\\*[^\\n]+:\\*\\*|$)`, 'i'))
  return match?.[1]?.trim() ?? ''
}

function exclusionReason(body) {
  const pattern = /OPERATOR EXCLUDED|Do not execute this unit/i
  if (!pattern.test(body)) return null
  const notes = namedSection(body, 'Notes')
  if (pattern.test(notes)) return notes
  return body.split('\n').find((line) => pattern.test(line)).replace(/^\s*(?:\*\*Notes:\*\*|\d+[.)]\s*\[[ xX]\])\s*/i, '').trim()
}

function unitFrom(lines, start, end) {
  const body = lines.slice(start.index, end).join('\n').trimEnd()
  const reason = exclusionReason(body)
  return Object.freeze({
    id: start.id,
    anchorId: start.anchorId,
    title: start.title,
    body,
    setup: namedSection(body, 'Setup'),
    setupSteps: checklist(namedSection(body, 'Setup')),
    exclusionDisposition: body.match(/\*\*Status:\*\*\s*([^\n]+)/i)?.[1]?.trim() ?? 'excluded',
    checks: checklist(namedSection(body, 'Checks')),
    notes: namedSection(body, 'Notes'),
    sourceDigest: digestText(body),
    excluded: reason !== null,
    exclusionReason: reason,
  })
}

export function parseEditedPlanShard(text) {
  if (typeof text !== 'string') throw new Error('EDITED_PLAN_SOURCE_INVALID: expected text')
  const lines = text.split(/\r?\n/)
  const starts = headingStarts(lines)
  const units = starts.map((start, index) => unitFrom(
    lines, start, starts[index + 1]?.index ?? lines.length,
  ))
  if (units.length === 0) throw new Error('EDITED_PLAN_NO_UNITS: no executable H3 sections found')
  const duplicate = units.find((unit, index) => units.findIndex((row) => row.id === unit.id) !== index)
  if (duplicate) throw new Error(`EDITED_PLAN_DUPLICATE_UNIT: ${duplicate.id}`)
  return Object.freeze({ sourceDigest: digestText(text), units })
}

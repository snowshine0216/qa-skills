import { adfToText, markdownToAdf } from '../../../../../lib/jira/adf.mjs'
import { canonicalJson } from '../canonical-json.mjs'
import { buildAssignmentNarrativeDoc } from './narrative.mjs'

export const ASSIGNMENT_MARKER = 'customer-defect-triage/assignment/v1'
export const RECOVERY_MARKER = 'customer-defect-triage/assignment-recovery/v1'
export const OVERRIDE_REASONS = Object.freeze([
  'domain_mismatch', 'availability', 'capacity', 'incorrect_team', 'other',
])

export const originAccountId = (decision) => (
  decision?.disposition === 'accepted' ? decision.proposedQePOC?.accountId ?? null : null
)

export const normalizeOverrideReason = ({ selectedAccountId, originAccountId: origin, overrideReason }) => {
  const isOverride = Boolean(origin && origin !== selectedAccountId)
  if (isOverride) {
    if (!OVERRIDE_REASONS.includes(overrideReason)) {
      throw new Error('Override reason is required when selected differs from the accepted origin')
    }
    return overrideReason
  }
  if (overrideReason != null) {
    throw new Error('Override reason must be null when selected matches or no accepted proposal exists')
  }
  return null
}

const extractText = (comment) => {
  if (typeof comment?.body === 'string') return comment.body
  if (comment?.body) return adfToText(comment.body)
  return ''
}

export const parseMarker = (comment) => {
  if (comment?.marker && typeof comment.marker === 'object') return comment.marker
  const text = extractText(comment)
  const start = text.lastIndexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    const parsed = JSON.parse(text.slice(start, end + 1))
    if (parsed?.marker === ASSIGNMENT_MARKER || parsed?.marker === RECOVERY_MARKER) return parsed
    return null
  } catch {
    return null
  }
}

const matchesCommand = (parsed, command) => parsed.payloadHash === command.payloadHash
  && (parsed.commandId === command.commandId || parsed.supersedesCommandId === command.commandId)

export const findValidMarkers = ({ comments, command, serviceAccountId }) =>
  (comments ?? []).flatMap((comment) => {
    const parsed = parseMarker(comment)
    if (!parsed || comment.author?.accountId !== serviceAccountId || !matchesCommand(parsed, command)) {
      return []
    }
    return [{ ...parsed, id: comment.id, schema: parsed.marker }]
  })

export const findValidMarker = (input) => findValidMarkers(input)[0] ?? null

export const buildMarkerPayload = (command, schema, extra = {}) => ({
  marker: schema,
  commandId: extra.commandId ?? command.commandId,
  payloadHash: command.payloadHash,
  selectedAccountId: command.selectedAccountId,
  ...extra,
})

export const buildAssignmentComment = (command, schema = ASSIGNMENT_MARKER, extra = {}) => {
  const { names, mentionNames, ...markerExtra } = extra
  const audit = markdownToAdf(
    `Assignment audit\n\`\`\`\n${canonicalJson(buildMarkerPayload(command, schema, markerExtra))}\n\`\`\``,
  )
  return buildAssignmentNarrativeDoc(command, audit, { names: names ?? mentionNames })
}

const CONFIDENCE_LEVELS = new Set(['high', 'medium', 'low', 'unknown'])

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function hasText(value) {
  return text(value).length > 0
}

function substantiveText(value) {
  return text(value).length >= 5 && !/^(?:unknown|tbd|none|n\/a|placeholder)$/i.test(text(value))
}

function validEvidence(evidence) {
  return Array.isArray(evidence) && evidence.length > 0
    && evidence.every((item) => isEvidenceLocator(item) && !/\b(?:replace-me|tbd|unknown|none)\b/i.test(item))
}

function alternativeErrors(alternatives) {
  if (!Array.isArray(alternatives)) return ['alternatives must be an array']
  return alternatives.flatMap((alternative, index) => [
    ...(!hasText(alternative?.team) ? [`alternative ${index + 1} requires a team`] : []),
    ...(!substantiveText(alternative?.reason) ? [`alternative ${index + 1} requires a reason`] : []),
    ...(!validEvidence(alternative?.evidence)
      ? [`alternative ${index + 1} requires at least one evidence locator`]
      : []),
  ])
}

function recommendationErrors(route) {
  const namedTeam = hasText(route?.recommendedTeam) && text(route.recommendedTeam) !== 'unknown'
  const unknownTeam = text(route?.recommendedTeam) === 'unknown'
  return [
    ...(!hasText(route?.recommendedTeam) ? ['recommendedTeam is required'] : []),
    ...(!CONFIDENCE_LEVELS.has(text(route?.confidence)) ? ['confidence must be high, medium, low, or unknown'] : []),
    ...(namedTeam && !substantiveText(route?.reason)
      ? ['a named recommendedTeam requires a substantive reason']
      : []),
    ...(namedTeam && !validEvidence(route?.evidence)
      ? ['a named recommendedTeam requires at least one evidence locator']
      : []),
    ...(unknownTeam && !substantiveText(route?.reason)
      ? ['unknown recommendedTeam requires a substantive reason']
      : []),
    ...(unknownTeam && !validEvidence(route?.evidence)
      ? ['unknown recommendedTeam requires at least one evidence locator']
      : []),
    ...(unknownTeam && text(route?.confidence) !== 'unknown'
      ? ['unknown recommendedTeam requires confidence unknown']
      : []),
    ...(unknownTeam && !substantiveText(route?.nextLookup)
      ? ['unknown recommendedTeam requires a nextLookup']
      : []),
  ]
}

export function validateTeamRouting(route) {
  const errors = [
    ...(route && typeof route === 'object' && !Array.isArray(route)
      ? []
      : ['team routing must be an object']),
  ]
  if (errors.length > 0) return { valid: false, errors }
  const routeErrors = [...recommendationErrors(route), ...alternativeErrors(route.alternatives)]
  return { valid: routeErrors.length === 0, errors: routeErrors }
}

function evidenceList(evidence) {
  return evidence.map((locator) => `\`${text(locator)}\``).join(', ')
}

function alternativesLines(alternatives) {
  if (alternatives.length === 0) return ['**Less appropriate alternatives:** none recorded.']
  return [
    '**Less appropriate alternatives:**',
    ...alternatives.map((alternative) => (
      `- **${text(alternative.team)}:** ${text(alternative.reason)} Evidence: ${evidenceList(alternative.evidence)}.`
    )),
  ]
}

export function renderRecommendedOwnership(route) {
  const validation = validateTeamRouting(route)
  if (!validation.valid) {
    throw new Error(`Cannot render invalid team routing:\n- ${validation.errors.join('\n- ')}`)
  }
  return [
    `**Recommended team:** ${text(route.recommendedTeam)}`,
    `**Reason:** ${text(route.reason) || 'Evidence is insufficient to recommend a specific team.'}`,
    `**Evidence:** ${validEvidence(route.evidence) ? evidenceList(route.evidence) : 'none recorded.'}`,
    `**Confidence:** ${text(route.confidence)}`,
    `**Current Jira assignee:** ${text(route.currentAssignee) || 'unknown'}`,
    ...alternativesLines(route.alternatives),
    ...(text(route.recommendedTeam) === 'unknown' ? [`**Next lookup:** ${text(route.nextLookup)}`] : []),
  ].join('\n')
}
import { isEvidenceLocator } from '../causation/evidence-values.mjs'

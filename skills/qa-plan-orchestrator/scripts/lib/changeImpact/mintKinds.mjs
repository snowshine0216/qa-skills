// PURE: kind-specific atoms from one generator-visible traceability row.
import { cellText, isCiteable } from './citeable.mjs'

const MODE_CUES = Object.freeze({
  authoring: [/\bauthoring\b/i, /\beditor\b/i],
  consumption: [/\bconsumption\b/i, /\bjson[-\s]?consumer\b/i],
})

export function atom(row, kind, subject, mint) {
  return {
    change_id: cellText(row.change_id),
    kind,
    subject,
    mint,
    state: cellText(row.state).toLowerCase(),
  }
}

function hasCue(text, mode) {
  return (MODE_CUES[mode] ?? []).some((pattern) => pattern.test(text))
}

function namedModes(text, modes) {
  return modes.filter((mode) => hasCue(text, mode))
}

function mentionsToken(text, token) {
  const lower = text.toLowerCase()
  const segments = token.split('-').filter(Boolean)
  if (segments.length === 0) return false
  const platform = segments[0].toLowerCase()
  if (!lower.includes(platform)) return false
  const restHit = segments.slice(1).some((segment) => lower.includes(segment.toLowerCase()))
  return restHit || namedModes(text, ['authoring', 'consumption']).length > 0
}

function unmatchedFragments(cell, matchedTokens) {
  return cell.split(',').map((part) => part.trim()).filter(Boolean).filter((fragment) => {
    return !matchedTokens.some((token) => mentionsToken(fragment, token))
  })
}

export function mintNamedCoordinates(row, platformMatrix = []) {
  const cell = cellText(row.surfaces)
  if (!isCiteable(cell)) return []
  const menu = Array.isArray(platformMatrix) ? platformMatrix : []
  const matchedTokens = menu
    .map((entry) => cellText(entry?.token))
    .filter((token) => token && mentionsToken(cell, token))
  const atoms = menu.flatMap((entry) => {
    const token = cellText(entry?.token)
    const modes = Array.isArray(entry?.modes) ? entry.modes : []
    if (!token || !mentionsToken(cell, token)) return []
    const modesHit = namedModes(cell, modes)
    const chosen = modesHit.length > 0 ? modesHit : modes
    return chosen.map((mode) => atom(row, 'named-coordinate-drop', `${token}/${mode}`, 'surfaces'))
  })
  const leftovers = unmatchedFragments(cell, matchedTokens)
  return [...atoms, ...leftovers.map((fragment) => atom(row, 'named-coordinate-drop', fragment, 'surfaces'))]
}

function isStoreCopyTransition(cell) {
  return /copies\b[\s\S]*\bstore\b/i.test(cell)
    || /omitted field/i.test(cell)
    || /\bdispatches\b/i.test(cell)
}

function isUserFacingTransition(cell) {
  if (isStoreCopyTransition(cell)) return false
  return /\sor\s/i.test(cell) || /->|→/.test(cell)
}

export function mintCollapsedTransitions(row) {
  const cell = cellText(row.state_transition)
  if (!isCiteable(cell) || !isUserFacingTransition(cell)) return []
  const parts = cell.split(/\s+or\s+/i).map((part) => part.trim()).filter(Boolean)
  return parts.map((subject) => atom(row, 'collapsed-transition', subject, 'state_transition'))
}

function backtickTokens(text) {
  return [...String(text ?? '').matchAll(/`([^`]+)`/g)].map((match) => match[1].trim()).filter(Boolean)
}

function formatTokens(text) {
  return [...String(text ?? '').matchAll(/\bL LTS\b/g)].map((match) => match[0])
}

export function mintUnboundOracle(row) {
  const cell = cellText(row.regression_oracle)
  if (!isCiteable(cell)) return []
  const source = backtickTokens(cell).filter((token) => /[A-Za-z]/.test(token) && !token.includes(' '))
  const formats = formatTokens(`${cell} ${cellText(row.boundary)}`)
  const tokens = [...new Set([...source, ...formats])]
  const subject = tokens.length > 0 ? tokens.join(' / ') : cell
  return [atom(row, 'unbound-oracle', subject, 'regression_oracle')]
}

function fallbackish(clause) {
  return /pause|fallback|still returns|before that branch|only when|absent|missing|sentinel|early return/i.test(clause)
}

function splitClauses(cell) {
  return cell.split(';').map((part) => part.trim()).filter((part) => isCiteable(part))
}

export function mintFallbacks(row) {
  const fromCondition = splitClauses(cellText(row.changed_condition))
    .filter(fallbackish)
    .map((subject) => atom(row, 'unexercised-fallback', subject, 'changed_condition'))
  const fromBoundary = splitClauses(cellText(row.boundary))
    .filter((clause) => fallbackish(clause) && /\bvs\b/i.test(clause))
    .map((subject) => atom(row, 'unexercised-fallback', subject, 'boundary'))
  return [...fromCondition, ...fromBoundary]
}

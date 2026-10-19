// Pure: review/prompt projection only. Raw plan bytes remain the digest authority.
// Passwords are discovered from the supported plan access table, never persisted
// in an auxiliary secret registry or machine-control artifact.
import { accessRows, maskCredentialProse, lanePasswordReference } from './credentialContext.mjs'
import { isBlockTerminator, isFenceDelimiter, isSectionHeader,
  V1_HEADER_RE, V2_HEADER_RE, V1_SECTION_KEYS, V2_SECTION_KEYS, V2_MARKER_RE,
} from '../progress-tracking/progressGrammar.mjs'

function projectProseLine(line, rows, sectionKey) {
  const prefix = sectionKey ? `**${sectionKey}:**` : /^\s*\d+\.\s*\[.\]\s*/.exec(line)?.[0] || ''
  return prefix + maskCredentialProse(line.slice(prefix.length), rows)
}

function projectionSectionKeys(text, accessHeader) {
  if (V2_MARKER_RE.test(text) || V2_MARKER_RE.test(accessHeader)) return V2_SECTION_KEYS
  let inFence = false
  for (const line of text.split('\n')) {
    if (isFenceDelimiter(line)) { inFence = !inFence; continue }
    if (inFence) continue
    if (V1_HEADER_RE.test(line)) return V1_SECTION_KEYS
    if (V2_HEADER_RE.test(line)) return V2_SECTION_KEYS
  }
  return V2_SECTION_KEYS // Standalone field projections have no document header.
}

function isStructuralAnchor(line, keys) {
  return /^<!--\s*unit:\s*\S+\s*-->$/.test(line.trim())
    || keys === V1_SECTION_KEYS && /^<!--\s*sid:\s*scenario-\d+\s*-->$/.test(line.trim())
}

export function redactPlanAccess(text, accessHeader = text) {
  const rows = accessRows(accessHeader)
  const keys = projectionSectionKeys(text, accessHeader)
  let mutableProse = false
  let passwordColumn = -1
  let inFence = false
  let inLegacyAccess = false
  let inField = false
  return text.split('\n').map((line) => {
    if (isFenceDelimiter(line)) {
      inFence = !inFence
      return mutableProse ? maskCredentialProse(line, rows) : line
    }
    if (inFence) return mutableProse ? maskCredentialProse(line, rows) : line
    const accessMarker = /^<!-- (\/?)library-unit-access -->$/.exec(line.trim())
    if (keys === V1_SECTION_KEYS && accessMarker) {
      inLegacyAccess = !accessMarker[1]
      mutableProse = inLegacyAccess
      inField = false
      return line
    }
    if (isBlockTerminator(line) || isStructuralAnchor(line, keys)) {
      mutableProse = false
      inField = false
    }
    const sectionKey = isSectionHeader(line, inLegacyAccess ? V2_SECTION_KEYS : keys)
    if (sectionKey) {
      mutableProse = ['Setup', 'Steps', 'Notes'].includes(sectionKey)
      inField = true
    }
    if (mutableProse) return projectProseLine(line, rows, sectionKey)
    if (inField) return line
    if (/^\|\s*Lane\s*\|/.test(line) && /\|\s*Password\s*\|/.test(line)) {
      passwordColumn = line.split('|').map((cell) => cell.trim()).indexOf('Password')
    } else if (passwordColumn >= 0 && /^\|\s*[1-5]\s*\|/.test(line)) {
      const cells = line.split('|')
      cells[passwordColumn] = ` ${lanePasswordReference(Number(cells[1].trim()))} `
      return cells.join('|')
    } else if (!line.startsWith('|')) passwordColumn = -1
    return line
  }).join('\n')
}

// Parse raw identities and immutable oracle text first. Only mutable execution
// prose carries rendered access; a password may itself be an identity token.
export function redactParsedPlanAccess(scenarios, accessHeader) {
  const rows = accessRows(accessHeader)
  const safeSteps = (steps) => steps.map((step) => ({ ...step,
    action: maskCredentialProse(step.action, rows),
  }))
  return scenarios.map((scenario) => ({ ...scenario,
    ...(scenario.steps ? { steps: safeSteps(scenario.steps) } : {}),
    ...(scenario.setup_steps ? { setup_steps: safeSteps(scenario.setup_steps) } : {}),
    ...(typeof scenario.notes === 'string' ? { notes: maskCredentialProse(scenario.notes, rows) } : {}),
  }))
}

export const PLAN_ACCESS_REFERENCE_LEGEND = 'Runtime references such as `${QA_LANE_1_PASS}` stand for exact values loaded from the gitignored .env by the existing credentials instructions. Expand references once in memory when executing, including references inside ordinary words; never print or persist expanded values. Review references symbolically without loading credentials. Public identities and oracles remain literal.'

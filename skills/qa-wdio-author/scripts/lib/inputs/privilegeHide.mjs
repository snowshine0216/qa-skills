export const PRIVILEGE_HIDE_TITLE =
  'Hide Edit Description and Rename Shortcut without manage, create, write, or folder-management rights'

const P0_P1_RE = /<P[01]>|\(P[01]\)/i
const ANY_PRIORITY_RE = /<P[0-3]>|\(P[0-3]\)/i
const SCENARIO_26_RE = /\bscenario-26\b/i
const SID_26_RE = /<!--\s*sid:\s*scenario-26\s*-->/i
const SKIP_RE = /\b(skipped|out-of-scope|out of scope|deferred)\b/i
const HEADING_RE = /^\s{0,3}#{1,6}\s+\S/
const BULLET_RE = /^\s*[-*+]\s+\S/

const hasP0orP1 = (line) => P0_P1_RE.test(line)
const hasScenario26 = (line) => SCENARIO_26_RE.test(line)
const isSidScenario26 = (line) => SID_26_RE.test(line)
const isSkipped = (line) => SKIP_RE.test(line)
const isMdHeading = (line) => HEADING_RE.test(line)
const isBullet = (line) => BULLET_RE.test(line)
const isHeadingOrBullet = (line) => isMdHeading(line) || isBullet(line)
const hasHideTitle = (line) => line.includes(PRIVILEGE_HIDE_TITLE)

function sectionText(line) {
  if (isMdHeading(line)) return line.replace(/^\s{0,3}#{1,6}\s+/, '')
  if (!isBullet(line) || ANY_PRIORITY_RE.test(line)) return ''
  return line.replace(/^\s*[-*+]\s+/, '')
}

function classifySurface(text) {
  if (/Library/i.test(text) || /Folder Browsing/i.test(text)) return 'library'
  if (/\bWorkstation\b/i.test(text) || /\bBI Web\b/i.test(text)) return 'other'
  if (/Coverage Draft/i.test(text)) return 'coverage'
  return ''
}

function surfaceFor(lines, index) {
  for (let i = index; i >= 0; i -= 1) {
    const surface = classifySurface(sectionText(lines[i]))
    if (surface) return surface
  }
  return ''
}

function allowsLibraryPrivilege(lines, index) {
  if (/Library/i.test(lines[index])) return true
  return surfaceFor(lines, index) !== 'other'
}

function firstNearbyHeading(lines, index, step) {
  let seen = 0
  for (let i = index + step; i >= 0 && i < lines.length && seen < 4; i += step) {
    if (!lines[i].trim()) continue
    seen += 1
    if (isMdHeading(lines[i])) return lines[i]
  }
  return ''
}

function nearbyHeading(lines, index) {
  return firstNearbyHeading(lines, index, 1) || firstNearbyHeading(lines, index, -1)
}

function nearbyHeadingIsP0orP1(lines, index) {
  if (hasP0orP1(lines[index])) return true
  const heading = nearbyHeading(lines, index)
  return Boolean(heading) && hasP0orP1(heading) && !isSkipped(heading)
}

function isPrivilegeHideCandidate(lines, index) {
  const line = lines[index]
  if (isHeadingOrBullet(line) && hasScenario26(line) && hasP0orP1(line)) return true
  if (isSidScenario26(line) && nearbyHeadingIsP0orP1(lines, index)) return true
  if (isHeadingOrBullet(line) && hasP0orP1(line) && hasHideTitle(line)) return true
  return false
}

function isInScopePrivilegeHide(lines, index) {
  if (isSkipped(lines[index])) return false
  if (!isPrivilegeHideCandidate(lines, index)) return false
  return allowsLibraryPrivilege(lines, index)
}

/** Pure: true iff the QA plan has in-scope Library P0/P1 privilege-hide (scenario-26). */
export function privilegeHideRequiresIneligibleUser(planMarkdown) {
  const text = String(planMarkdown ?? '')
  if (!text.trim()) return false
  const lines = text.split(/\r?\n/)
  return lines.some((_, index) => isInScopePrivilegeHide(lines, index))
}

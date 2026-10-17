import { assertCurrentChangeCoverage } from '../changeImpact/projectedChangeCoverage.mjs'
import { deriveProjectedSuggestions } from './projectedSuggestions.mjs'
import { renderAutomationSuggestions } from './renderAutomationSuggestions.mjs'
import { canonical } from '../spineEvidence/spineProjectionSchema.mjs'
// PURE: live blocking_gaps for the Automation suggestions section.
import { cellText } from '../changeImpact/citeable.mjs'
import { isLibraryAuthorable } from './e2eSurfaces.mjs'
import { parseAutomationSuggestions } from './parseAutomationSuggestions.mjs'

const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
const BIND_KEY = /^[A-Z0-9]+(?:_[A-Z0-9]+)+$/
const DASH = new Set(['', '—'])

function blank(value) {
  return DASH.has(cellText(value))
}

function unitGaps(rows) {
  return rows.flatMap((row) => {
    const gaps = []
    if (blank(row.change_id)) gaps.push('blank unit change_id')
    if (blank(row.repo)) gaps.push('blank unit repo')
    if (blank(row.path)) gaps.push('blank unit path')
    if (blank(row.cases)) gaps.push('empty cases')
    return gaps
  })
}

function fixtureRoleGap(row) {
  const role = cellText(row.fixture_role)
  if (blank(role)) return []
  if (GUID.test(role) || BIND_KEY.test(role)) {
    return [`malformed fixture_role: ${role}`]
  }
  return []
}

function libraryKey(row) {
  return [row.surface, row.mode, row.transition, row.oracle, row.sentinel].join('\0')
}

function e2eGaps(rows) {
  const gaps = []
  const libraryKeys = new Set()
  const skipKeys = new Set()
  for (const row of rows) {
    const library = isLibraryAuthorable(row.surface)
    if (blank(row.change_id) || blank(row.surface)) gaps.push('blank required e2e cell')
    if (/\bauthoring or consumption\b/i.test(cellText(row.mode))) {
      gaps.push('authoring or consumption in mode')
    }
    if (/filter or selector/i.test(cellText(row.transition))) {
      gaps.push('filter or selector in transition')
    }
    gaps.push(...fixtureRoleGap(row))
    if (library) {
      if (blank(row.transition)) gaps.push('blank required e2e cell')
      if (!blank(row.skip)) gaps.push('non-empty skip on Library')
      const key = libraryKey(row)
      if (libraryKeys.has(key)) gaps.push('duplicate Library uniqueness tuple')
      libraryKeys.add(key)
    } else {
      if (blank(row.skip)) gaps.push(`empty skip on non-Library ${cellText(row.surface)}`)
      const key = `${cellText(row.change_id)}\0${cellText(row.surface)}`
      if (skipKeys.has(key)) gaps.push('duplicate skip (change_id, surface)')
      skipKeys.add(key)
    }
  }
  return gaps
}

function halfGaps(half, label, rowGaps) {
  if (!half.present) return [`missing ### ${label}`]
  if (!half.parseable) return [`unparseable ${label.toLowerCase()} table`]
  return rowGaps(half.rows)
}

export function liveAutomationGaps(planText, options = {}) {
  if (Object.hasOwn(options, 'changeCoverage')) {
    try {
      const changeCoverage = assertCurrentChangeCoverage(options.changeCoverage, planText)
      const expected = parseAutomationSuggestions(renderAutomationSuggestions(deriveProjectedSuggestions({ ...options, changeCoverage })))
      const actual = parseAutomationSuggestions(planText)
      const shape = liveAutomationGaps(planText)
      return [...shape, ...(canonical(actual) === canonical(expected) ? [] : ['AUTOMATION_PROVENANCE_INVALID: current suggestions table mismatch'])]
    } catch (error) { return [error.message] }
  }
  const parsed = parseAutomationSuggestions(planText)
  if (!parsed.present) return ['missing ## Automation suggestions']
  return [
    ...halfGaps(parsed.unit, 'Unit-coverage suggestions', unitGaps),
    ...halfGaps(parsed.e2e, 'E2e-coverage suggestions', e2eGaps),
  ]
}

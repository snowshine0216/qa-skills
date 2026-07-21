import { describe, it, expect } from 'vitest'
import {
  normalizeIssueKey,
  APPROVED_SOURCE_RULES,
  normalizeSourceFamily,
  getApprovedSourceRule,
  getField,
  normalizeSkillName,
  normalizeStatus,
  isApprovedSkill,
} from '../../lib/context/contextSourcePolicy.mjs'

// contextRules.mjs (the facade) had no dedicated test file before this
// batch's decomposition — this is first-ever coverage of the physical-home
// module, not a pre-existing characterization pin.
describe('contextSourcePolicy', () => {
  it('normalizeIssueKey trims and uppercases', () => {
    expect(normalizeIssueKey('  bcin-8171 ')).toBe('BCIN-8171')
    expect(normalizeIssueKey(null)).toBe('')
  })

  it('normalizeSourceFamily trims and lowercases', () => {
    expect(normalizeSourceFamily(' Jira ')).toBe('jira')
  })

  it('getApprovedSourceRule resolves a known family and returns null for unknown', () => {
    expect(getApprovedSourceRule('jira')).toBe(APPROVED_SOURCE_RULES.jira)
    expect(getApprovedSourceRule('unknown')).toBeNull()
  })

  it('APPROVED_SOURCE_RULES covers exactly jira/confluence/github/figma with expected shapes', () => {
    expect(Object.keys(APPROVED_SOURCE_RULES).sort()).toEqual(['confluence', 'figma', 'github', 'jira'])
    expect(APPROVED_SOURCE_RULES.jira.approvedSkills).toEqual(['jira-cli'])
    expect(APPROVED_SOURCE_RULES.figma.allowsBrowserFetch).toBe(true)
    expect(APPROVED_SOURCE_RULES.figma.requiresAuthValidation).toBe(false)
  })

  it('getField reads camelCase, falling back to snake_case', () => {
    expect(getField({ sourceFamily: 'jira' }, 'sourceFamily', 'source_family')).toBe('jira')
    expect(getField({ source_family: 'jira' }, 'sourceFamily', 'source_family')).toBe('jira')
    expect(getField({}, 'sourceFamily', 'source_family')).toBeUndefined()
  })

  it('normalizeSkillName / normalizeStatus trim and lowercase', () => {
    expect(normalizeSkillName(' Jira-CLI ')).toBe('jira-cli')
    expect(normalizeStatus(' PASS ')).toBe('pass')
  })

  it('isApprovedSkill checks membership in the rule\'s approvedSkills after normalizing', () => {
    expect(isApprovedSkill(APPROVED_SOURCE_RULES.jira, 'Jira-CLI')).toBe(true)
    expect(isApprovedSkill(APPROVED_SOURCE_RULES.jira, 'browser')).toBe(false)
  })
})

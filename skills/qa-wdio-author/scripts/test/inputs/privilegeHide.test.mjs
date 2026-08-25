import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { privilegeHideRequiresIneligibleUser } from '../../lib/inputs/privilegeHide.mjs'

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const readFixture = (name) => readFileSync(join(fixtures, name), 'utf8')

const HIDE_TITLE = 'Hide Edit Description and Rename Shortcut without manage, create, write, or folder-management rights'

describe('privilegeHideRequiresIneligibleUser', () => {
  it('is true for the live coverage-draft hide bullet without the scenario-26 token', () => {
    expect(privilegeHideRequiresIneligibleUser(readFixture('qa_plan_with_scenario-26.md'))).toBe(true)
    expect(readFixture('qa_plan_with_scenario-26.md')).not.toMatch(/scenario-26/i)
  })

  it('is false when the plan has only other Library P0 scenarios', () => {
    expect(privilegeHideRequiresIneligibleUser(readFixture('qa_plan_without_scenario-26.md'))).toBe(false)
  })

  it('is false when scenario-26 is only P2 or P3', () => {
    expect(privilegeHideRequiresIneligibleUser(readFixture('qa_plan_scenario-26_p2.md'))).toBe(false)
  })

  it('is true for a heading or bullet with word-boundary scenario-26 and P0/P1 on the same line', () => {
    expect(privilegeHideRequiresIneligibleUser('### scenario-26 — Hide add/edit (P0)\n')).toBe(true)
    expect(privilegeHideRequiresIneligibleUser('* <P1> scenario-26 hide description\n')).toBe(true)
    expect(privilegeHideRequiresIneligibleUser('- (P0) scenario-26 privilege hide\n')).toBe(true)
    expect(privilegeHideRequiresIneligibleUser('### SCENARIO-26 — Hide (P1)\n')).toBe(true)
  })

  it('does not match scenario-260 as scenario-26', () => {
    expect(privilegeHideRequiresIneligibleUser('### scenario-260 — Hide (P0)\n')).toBe(false)
  })

  it('is true for an HTML sid comment when the nearby heading is P0 or P1', () => {
    const markdown = [
      '## Coverage Draft',
      '- Library Home item-info',
      '<!-- sid: scenario-26 -->',
      '### Hide Add/Edit description (P0)',
      '',
    ].join('\n')
    expect(privilegeHideRequiresIneligibleUser(markdown)).toBe(true)
  })

  it('is false for an HTML sid comment whose nearby heading is only P2', () => {
    const markdown = [
      '## Coverage Draft',
      '- Library Home',
      '<!-- sid: scenario-26 -->',
      '### Hide Add/Edit description (P2)',
      '',
    ].join('\n')
    expect(privilegeHideRequiresIneligibleUser(markdown)).toBe(false)
  })

  it('is false when the matching line is skipped, out-of-scope, or deferred', () => {
    expect(privilegeHideRequiresIneligibleUser(`* <P0> scenario-26 hide (skipped)\n`)).toBe(false)
    expect(privilegeHideRequiresIneligibleUser(`* <P0> scenario-26 hide [out-of-scope]\n`)).toBe(false)
    expect(privilegeHideRequiresIneligibleUser(`* <P0> ${HIDE_TITLE} deferred\n`)).toBe(false)
  })

  it('is false when the hide line is exclusively under Workstation or BI Web', () => {
    const markdown = [
      '## Coverage Draft',
      '- Workstation',
      '    - BI Web',
      `        * <P0> ${HIDE_TITLE}`,
      '',
    ].join('\n')
    expect(privilegeHideRequiresIneligibleUser(markdown)).toBe(false)
  })

  it('is true when the hide line itself names Library', () => {
    const markdown = [
      '## Coverage Draft',
      '- Workstation',
      `    * <P0> ${HIDE_TITLE} on Library Home`,
      '',
    ].join('\n')
    expect(privilegeHideRequiresIneligibleUser(markdown)).toBe(true)
  })

  it('is true for a Coverage Draft hide bullet with Library Home nearby', () => {
    const markdown = [
      '## Coverage Draft',
      '- Library Home item-info',
      '    * <P0> Save a Library Home description',
      '- Eligibility',
      `    * <P0> ${HIDE_TITLE}`,
      '',
    ].join('\n')
    expect(privilegeHideRequiresIneligibleUser(markdown)).toBe(true)
  })
})

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SKILL_MD = fileURLToPath(new URL('../../../SKILL.md', import.meta.url))
const REPRODUCE_MD = fileURLToPath(new URL('../../../references/reproduce.md', import.meta.url))
const NAMED_SESSION = fileURLToPath(
  new URL('../../../../strategy-test/interaction-skills/named-session.md', import.meta.url),
)
const PLAYWRIGHT_SKILL = fileURLToPath(new URL('../../../../playwright-cli/SKILL.md', import.meta.url))

describe('CDA close epilogue', () => {
  const skill = readFileSync(SKILL_MD, 'utf8')
  const reproduce = readFileSync(REPRODUCE_MD, 'utf8')

  it('SKILL.md includes a named playwright-cli close', () => {
    expect(skill).toMatch(/SESSION=|SESSION:-/)
    expect(skill).toMatch(/playwright-cli -s="\$SESSION" close/)
  })

  it('SKILL.md does not close at the confirm / reproduced gate', () => {
    expect(skill).toMatch(/Do NOT close|do not close/i)
    expect(skill).toMatch(/(confirm|reproduced)[\s\S]{0,240}(Do NOT close|do not close)|(Do NOT close|do not close)[\s\S]{0,240}(confirm|reproduced)/i)
  })

  it('reproduce.md stays on the session after confirmed repro for inspect', () => {
    expect(reproduce).toMatch(/After a confirmed repro/)
    expect(reproduce).toMatch(/same playwright-cli session/)
    expect(reproduce).toMatch(/inspect\.md/)
  })

  it('reproduce.md mentions close when the skill ends', () => {
    expect(reproduce).toMatch(/close/)
    expect(reproduce).toMatch(/skill ends|ends without inspect|after inspect/i)
  })
})

describe('standalone named close', () => {
  it('named-session.md tells standalone runs to close by name', () => {
    const named = readFileSync(NAMED_SESSION, 'utf8')
    expect(named).toMatch(/Standalone \(non-qa-browser-test\)/)
    expect(named).toMatch(/close that name/)
  })

  it('playwright-cli SKILL.md prefers named close after the work is done', () => {
    const pw = readFileSync(PLAYWRIGHT_SKILL, 'utf8')
    expect(pw).toMatch(/playwright-cli -s=.* close/)
    expect(pw).toMatch(/headed Chrome/i)
  })
})

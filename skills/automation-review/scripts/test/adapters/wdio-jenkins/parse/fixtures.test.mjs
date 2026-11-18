import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const fixtureFiles = () => readdirSync(FIXTURES).filter((f) => f.endsWith('.txt'))
const read = (f) => readFileSync(join(FIXTURES, f), 'utf8')

// password= followed by anything but a mask, whitespace, a quote or end of line.
const UNMASKED_PASSWORD = /password=[^*\s'"]/i
const URL_CREDENTIAL = /:\/\/[^\s/:@]+:(?!\*\*\*@)[^\s@]+@/
const PERSONAL = /--save2DB\.owner=(?!QA Owner)|"owner":|@microstrategy\.com/

describe('console fixtures are sanitized', () => {
  it('has fixtures to check', () => {
    expect(fixtureFiles().length).toBeGreaterThanOrEqual(4)
  })

  it.each(fixtureFiles())('%s has no unmasked password', (f) => {
    expect(read(f)).not.toMatch(UNMASKED_PASSWORD)
  })

  it.each(fixtureFiles())('%s has no credential embedded in a URL', (f) => {
    expect(read(f)).not.toMatch(URL_CREDENTIAL)
  })

  it.each(fixtureFiles())('%s has no personal owner or email', (f) => {
    expect(read(f)).not.toMatch(PERSONAL)
  })

  it('the detector itself flags an unmasked password', () => {
    expect('--params.credentials.password=hunter2').toMatch(UNMASKED_PASSWORD)
    expect('--params.credentials.password=***').not.toMatch(UNMASKED_PASSWORD)
    expect('--params.credentials.password= --x').not.toMatch(UNMASKED_PASSWORD)
    expect('postgresql://u:secret@h:5432/db').toMatch(URL_CREDENTIAL)
    expect('postgresql://u:***@h:5432/db').not.toMatch(URL_CREDENTIAL)
  })
})

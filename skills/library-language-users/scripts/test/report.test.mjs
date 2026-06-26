// skills/library-language-users/scripts/test/report.test.mjs
import { describe, it, expect } from 'vitest'
import { renderReport } from '../lib/report.mjs'

describe('renderReport', () => {
  it('renders a header and one row per result (model A columns)', () => {
    const md = renderReport('run-123', [
      {
        base: 'English (India)',
        languageStatus: 'created',
        username: 'aexpm_en-IN',
        userStatus: 'created',
        langSet: 'ok',
        note: '',
      },
      {
        base: 'Klingon',
        languageStatus: 'error',
        username: '-',
        userStatus: '-',
        langSet: '-',
        note: 'unknown base language',
      },
    ])
    expect(md).toContain('# library-language-users — run-123')
    expect(md).toContain('| Base | Language | User | User status | My Language | Note |')
    expect(md).toContain('| English (India) | created | aexpm_en-IN | created | ok |  |')
    expect(md).toContain('| Klingon | error | - | - | - | unknown base language |')
  })
})

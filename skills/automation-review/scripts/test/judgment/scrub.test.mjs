// secretValues feeds the packet scrub and the self-test's no-secrets check: every secret field of a
// Case counts, the F1d setup account's password included.
import { describe, expect, it } from 'vitest'
import { SECRET_MARK, scrubStrings, secretValues } from '../../lib/judgment/scrub.mjs'

const KASE = Object.freeze({
  account: { user: { value: 'qa_user', source: 's' }, password: { value: 'Case-Pw-1', source: 's', secret: true } },
  setupAccount: { user: { value: 'setup_user', source: 's' }, password: { value: 'Setup-Pw-2', source: 's', secret: true } },
})

describe('secretValues / scrubStrings', () => {
  it('lists the setup account password with the case password', () => {
    expect(secretValues(KASE)).toEqual(['Case-Pw-1', 'Setup-Pw-2'])
  })

  it('scrubs the setup password from any copied text', () => {
    expect(scrubStrings({ note: 'ran with Setup-Pw-2' }, secretValues(KASE))).toEqual({ note: `ran with ${SECRET_MARK}` })
  })
})

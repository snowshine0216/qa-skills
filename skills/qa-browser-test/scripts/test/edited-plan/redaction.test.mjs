import { describe, expect, it } from 'vitest'
import { redactText, redactUnit } from '../../lib/edited-plan/redaction.mjs'

const TEST_PASSWORD = 'qbt-synthetic-credential-a7f4-1'

describe('edited-plan redaction', () => {
  it('preserves ordinary password UI prose while redacting genuine secret instructions', () => {
    const text = redactText(`The password field is masked. Use password ${TEST_PASSWORD}.`, [])
    expect(text).toContain('The password field is masked.')
    expect(text).not.toContain(TEST_PASSWORD)
  })

  it('normalizes secret-bearing check text the same way as its dispatched body', () => {
    const normalized = redactUnit({
      body: '**Checks:**\n- [ ] Password swordfish is rejected.',
      checks: ['Password swordfish is rejected.'], setup: '', notes: '',
    }, ['swordfish'])
    expect(normalized.body).toContain('[REDACTED_CREDENTIAL]')
    expect(normalized.checks).toEqual(['Password [REDACTED_CREDENTIAL] is rejected.'])
  })
})

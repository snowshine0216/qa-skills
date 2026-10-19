import { expect, it } from 'vitest'
import { credentialOccurrences, maskCredentialProse } from '../../lib/test-plan/credentialContext.mjs'

it('removes every accepted explicit occurrence across passwords and arbitrary access wording', () => {
  for (const password of ['scenario', 'synthetic secret', 'x.y+z?', 'quoted-value']) {
    const rows = Object.freeze([Object.freeze({ url: 'https://synthetic.invalid/Library', user: 'ai-admin-1', password })])
    const lines = [
      `ai-admin-1; any wording ${password}.`,
      `https://synthetic.invalid/Library ${password}`,
      `any wording \`${password}\``,
      `any wording "${password}"`,
      `any wording '${password}'`,
      `Password: ${password}`,
    ]
    for (const line of lines) {
      expect(credentialOccurrences(line, rows)).not.toHaveLength(0)
      expect(maskCredentialProse(line, rows)).not.toContain(password)
      expect(maskCredentialProse(line, rows)).toContain('${QA_LANE_1_PASS}')
    }
    expect(rows[0].password).toBe(password)
  }
})

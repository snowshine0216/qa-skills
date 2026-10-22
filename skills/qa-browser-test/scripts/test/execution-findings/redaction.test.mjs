import { expect, it } from 'vitest'
import { redactText } from '../../lib/execution-findings/redaction.mjs'

it.each([
  ['trial+value', 'trial%2bvalue'], ['trial+value', 'trial%2Bvalue'],
  ['trial/value', 'trial%2fvalue'], ['trial/value', 'trial%2Fvalue'],
  ['trial value', 'trial+value'], ['trial value', 'trial%20value'],
])('redacts known URL value encoding %s as %s without changing nonsecret URL fields', (secret, encoded) => {
  expect(redactText(`https://qa.example/Library?return=${encoded}&region=East`, [secret]))
    .toBe('https://qa.example/Library?return=[REDACTED]&region=East')
})
it('keeps literal credential matching case-sensitive and treats form plus only in query values', () => {
  expect(redactText('Trial/Value trial+value https://qa.example/Library?return=Trial%2fValue&region=East', ['trial/value', 'trial value']))
    .toBe('Trial/Value trial+value https://qa.example/Library?return=Trial%2fValue&region=East')
})

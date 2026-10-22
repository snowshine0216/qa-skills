import { expect, it } from 'vitest'
import { redactText } from '../../lib/execution-findings/redaction.mjs'

it.each([
  ['trial+value', 'trial%2bvalue'], ['trial+value', 'trial%2Bvalue'],
  ['trial/value', 'trial%2fvalue'], ['trial/value', 'trial%2Fvalue'],
  ['trial value', 'trial+value'], ['trial value', 'trial%20value'],
  ['trial$value', '%74rial%24value'], ['trial value', '%74rial+value'],
  ['trial$value', '%74%72%69%61%6c%24%76%61%6C%75%65'],
  ['trial$value', '%74rial$value'], ['éclair/试', '%c3%a9%63lair%2f%e8%af%95'],
])('redacts known URL value encoding %s as %s without changing nonsecret URL fields', (secret, encoded) => {
  expect(redactText(`https://qa.example/Library?return=${encoded}&region=East`, [secret]))
    .toBe('https://qa.example/Library?return=[REDACTED]&region=East')
})
it('keeps literal credential matching case-sensitive and treats form plus only in query values', () => {
  expect(redactText('Trial/Value trial+value https://qa.example/Library?return=Trial%2fValue&region=East', ['trial/value', 'trial value']))
    .toBe('Trial/Value trial+value https://qa.example/Library?return=Trial%2fValue&region=East')
})

it('keeps single-layer matching case-sensitive, preserves safe percent bytes and does not recursively decode', () => {
  const url = 'https://qa.example/Library?return=%54rial%24value&retry=%2574rial%2524value&region=%45ast&bad=%ZZ'
  expect(redactText(url, ['trial$value'])).toBe(url)
  expect(redactText('Outside %74rial+value', ['trial value'])).toBe('Outside %74rial+value')
})
it('accepts independently percent-encoded ASCII and UTF-8 characters in a known value', () => {
  const secret = "aA0-_.!~*'()/$ é试"
  for (const [index, character] of [...secret].entries()) {
    const encoded = [...new TextEncoder().encode(character)].map((byte) => `%${byte.toString(16).padStart(2, '0')}`).join('')
    const variant = [...secret].map((part, offset) => offset === index ? encoded : part).join('')
    expect(redactText(variant, [secret])).toBe('[REDACTED]')
  }
})

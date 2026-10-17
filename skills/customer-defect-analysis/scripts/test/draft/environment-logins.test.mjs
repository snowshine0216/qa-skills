import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  PASSWORD_PLACEHOLDERS,
  assertEnvironmentLogins,
  customerEnvWasUsed,
  validateReproLogins,
} from '../../lib/draft/environment-logins.mjs'

const FIXTURE_PASSWORD = 'FixturePass123'
const temps = []

const INHOUSE = Object.freeze({
  env: 'inhouse',
  url: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary',
  project: 'MicroStrategy Tutorial',
  user: 'mstr1',
})

const TICKET = Object.freeze({
  env: 'ticket-env',
  url: 'https://customer.example.com/MicroStrategyLibrary',
  project: 'Customer Project',
  user: 'cust_user',
})

function tempRunRoot() {
  const runRoot = mkdtempSync(join(tmpdir(), 'cda-env-logins-'))
  temps.push(runRoot)
  return runRoot
}

function reproducedStatus(logins) {
  return { inhouseStatus: 'reproduced-confirmed', logins }
}

function envBlock(label, login, {
  password = FIXTURE_PASSWORD,
  omitPassword = true,
  project = login.project,
  user = login.user,
  url = login.url,
} = {}) {
  const lines = [
    `**${label}:** \`${url}\``,
    `- Project: ${project}`,
    `- User: \`${user}\``,
  ]
  if (!omitPassword) lines.push(`- Password: \`${password}\``)
  return lines.join('\n')
}

function inhouseBlock(options) {
  return envBlock('In-house', INHOUSE, options)
}

function ticketBlock(options) {
  return envBlock('Ticket env', TICKET, options)
}

function commentWithEnvironment(...blocks) {
  return [
    '## Investigation result',
    '**Result:** Reproduced in-house. This is **not a proven regression**.',
    '### Environment and fixture',
    blocks.join('\n\n'),
    '',
    '**Object:** Sample crosstab.',
    '### Detailed reproduction steps',
    '1. Replay the reported action.',
  ].join('\n')
}

function thrownMessage(fn) {
  try {
    fn()
  } catch (error) {
    return String(error.message)
  }
  throw new Error('expected function to throw')
}

afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop(), { recursive: true, force: true })
})

describe('PASSWORD_PLACEHOLDERS compatibility export', () => {
  it('retains the frozen placeholder vocabulary', () => {
    expect(PASSWORD_PLACEHOLDERS).toContain('[REDACTED]')
    expect(Object.isFrozen(PASSWORD_PLACEHOLDERS)).toBe(true)
  })
})

describe('validateReproLogins', () => {
  it('accepts reproduced-confirmed with an inhouse login and no password key', () => {
    expect(validateReproLogins(reproducedStatus([INHOUSE]))).toEqual({ valid: true, errors: [] })
  })

  it('rejects a login row with a password key', () => {
    const result = validateReproLogins(reproducedStatus([{ ...INHOUSE, password: FIXTURE_PASSWORD }]))
    expect(result.valid).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/must not include a password/i),
    ]))
    expect(result.errors.join('\n')).not.toContain(FIXTURE_PASSWORD)
  })

  it('rejects reproduced-confirmed when the logins key is missing', () => {
    const result = validateReproLogins({ inhouseStatus: 'reproduced-confirmed' })
    expect(result.valid).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/logins/i),
    ]))
  })

  it('rejects reproduced-confirmed without an inhouse login', () => {
    const result = validateReproLogins(reproducedStatus([TICKET]))
    expect(result.valid).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/inhouse/i),
    ]))
  })
})

describe('customerEnvWasUsed', () => {
  it('is false when customer-env is missing', () => {
    expect(customerEnvWasUsed({ runRoot: tempRunRoot() })).toBe(false)
  })

  it('is false when customer-env is empty', () => {
    const runRoot = tempRunRoot()
    mkdirSync(join(runRoot, 'customer-env'))
    expect(customerEnvWasUsed({ runRoot })).toBe(false)
  })

  it('is true when customer-env has a nonempty non-dotfile child', () => {
    const runRoot = tempRunRoot()
    mkdirSync(join(runRoot, 'customer-env'))
    writeFileSync(join(runRoot, 'customer-env', 'shot.png'), 'png')
    expect(customerEnvWasUsed({ runRoot })).toBe(true)
  })

  it('is false when the only child is .DS_Store', () => {
    const runRoot = tempRunRoot()
    mkdirSync(join(runRoot, 'customer-env'))
    writeFileSync(join(runRoot, 'customer-env', '.DS_Store'), 'mac')
    expect(customerEnvWasUsed({ runRoot })).toBe(false)
  })

  it('is false for a nested customer-env/subdir/file and does not recurse', () => {
    const runRoot = tempRunRoot()
    mkdirSync(join(runRoot, 'customer-env', 'subdir'), { recursive: true })
    writeFileSync(join(runRoot, 'customer-env', 'subdir', 'file'), 'nested')
    expect(customerEnvWasUsed({ runRoot })).toBe(false)
  })

  it('is true when a --file path has a customer-env segment outside the run tree', () => {
    expect(customerEnvWasUsed({
      runRoot: tempRunRoot(),
      publishFiles: ['/tmp/other-tree/customer-env/shot.png'],
    })).toBe(true)
  })
})

describe('assertEnvironmentLogins', () => {
  const check = (markdown, logins = [INHOUSE], customerEnvUsed = false) => assertEnvironmentLogins({
    markdown, reproStatus: reproducedStatus(logins), customerEnvUsed,
  })
  it('accepts credential-free legacy blocks and does not require usernames', () => {
    expect(() => check(commentWithEnvironment(inhouseBlock()))).not.toThrow()
    expect(() => check(commentWithEnvironment(inhouseBlock().replace(/- User:.*/, '')))).not.toThrow()
    expect(() => check(commentWithEnvironment(inhouseBlock(), ticketBlock()), [INHOUSE, TICKET])).not.toThrow()
  })
  it('preserves labeled legacy environment order and matching project identity', () => {
    expect(() => check(commentWithEnvironment(ticketBlock(), inhouseBlock()), [INHOUSE, TICKET])).toThrow(/before Ticket env/)
    expect(() => check(commentWithEnvironment(inhouseBlock({ project: TICKET.project })))).toThrow(/Project does not match/)
    expect(() => check(commentWithEnvironment(inhouseBlock({ user: TICKET.user })))).toThrow(/User does not match/)
  })
  it.each(['real-secret', '[REDACTED]', '<password>', 'NONE'])('rejects Password fields including %s', (password) => {
    const message = thrownMessage(() => check(commentWithEnvironment(inhouseBlock({ omitPassword: false, password }))))
    expect(message).toMatch(/credential/i)
    expect(message).not.toContain(password)
  })
  it('rejects credential-bearing hidden comments and notes', () => {
    expect(() => check(commentWithEnvironment(inhouseBlock()) + '\n<!-- Password: hidden -->')).toThrow(/credential/)
    expect(() => check(commentWithEnvironment(inhouseBlock()) + '\n- Notes: token=hidden')).toThrow(/credential/)
  })
  it('preserves customer-env use and extra-ticket-env gates', () => {
    expect(() => check(commentWithEnvironment(inhouseBlock()), [INHOUSE], true)).toThrow(/ticket-env/)
    expect(() => check(commentWithEnvironment(inhouseBlock(), ticketBlock()))).toThrow(/without a ticket-env login/)
  })
})

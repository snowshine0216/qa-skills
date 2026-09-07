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
  omitPassword = false,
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

describe('PASSWORD_PLACEHOLDERS', () => {
  it('is the frozen whole-value placeholder list', () => {
    expect(PASSWORD_PLACEHOLDERS).toEqual([
      '[REDACTED]',
      'REDACTED',
      'CHANGE_ME',
      'TBD',
      'unknown',
      'none',
      '***',
      '<password>',
      '[password]',
    ])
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
  it('accepts an in-house-only comment that matches logins', () => {
    expect(() => assertEnvironmentLogins({
      markdown: commentWithEnvironment(inhouseBlock()),
      reproStatus: reproducedStatus([INHOUSE]),
      customerEnvUsed: false,
    })).not.toThrow()
  })

  it('accepts both blocks when In-house is first', () => {
    expect(() => assertEnvironmentLogins({
      markdown: commentWithEnvironment(inhouseBlock(), ticketBlock({ password: 'CustPass456' })),
      reproStatus: reproducedStatus([INHOUSE, TICKET]),
      customerEnvUsed: false,
    })).not.toThrow()
  })

  it('rejects both blocks when Ticket env is written before In-house', () => {
    expect(() => assertEnvironmentLogins({
      markdown: commentWithEnvironment(ticketBlock({ password: 'CustPass456' }), inhouseBlock()),
      reproStatus: reproducedStatus([INHOUSE, TICKET]),
      customerEnvUsed: false,
    })).toThrow(/In-house.*before Ticket env/i)
  })

  it('rejects Project and User swapped across the two blocks', () => {
    const message = thrownMessage(() => assertEnvironmentLogins({
      markdown: commentWithEnvironment(
        inhouseBlock({ project: TICKET.project, user: TICKET.user }),
        ticketBlock({ project: INHOUSE.project, user: INHOUSE.user, password: 'CustPass456' }),
      ),
      reproStatus: reproducedStatus([INHOUSE, TICKET]),
      customerEnvUsed: false,
    }))
    expect(message).toMatch(/Project does not match logins/i)
    expect(message).toMatch(/User does not match logins/i)
  })

  it('rejects Ticket env omitting Password even when In-house has one', () => {
    const message = thrownMessage(() => assertEnvironmentLogins({
      markdown: commentWithEnvironment(inhouseBlock(), ticketBlock({ omitPassword: true })),
      reproStatus: reproducedStatus([INHOUSE, TICKET]),
      customerEnvUsed: false,
    }))
    expect(message).toMatch(/ticket-env Environment block is missing Password/)
    expect(message).not.toContain(FIXTURE_PASSWORD)
  })

  it('rejects a missing Password and does not include FixturePass123', () => {
    const message = thrownMessage(() => assertEnvironmentLogins({
      markdown: commentWithEnvironment(inhouseBlock({ omitPassword: true })),
      reproStatus: reproducedStatus([INHOUSE]),
      customerEnvUsed: false,
    }))
    expect(message).toMatch(/in-house Environment block is missing Password/)
    expect(message).not.toContain(FIXTURE_PASSWORD)
  })

  it.each([
    '[REDACTED]',
    'NONE',
    '<password from the ticket or QA_LIBRARY_* / QA_BI_*>',
    '<password from the ticket>',
  ])('rejects placeholder password %s without leaking FixturePass123', (password) => {
    const message = thrownMessage(() => assertEnvironmentLogins({
      markdown: commentWithEnvironment(inhouseBlock({ password })),
      reproStatus: reproducedStatus([INHOUSE]),
      customerEnvUsed: false,
    }))
    expect(message).toMatch(/placeholder/i)
    expect(message).not.toContain(FIXTURE_PASSWORD)
  })

  it('does not treat a Notes line that mentions Password as the Password field', () => {
    const markdown = commentWithEnvironment([
      `**In-house:** \`${INHOUSE.url}\``,
      `- Project: ${INHOUSE.project}`,
      `- User: \`${INHOUSE.user}\``,
      '- Notes: Password: vault',
    ].join('\n'))
    const message = thrownMessage(() => assertEnvironmentLogins({
      markdown,
      reproStatus: reproducedStatus([INHOUSE]),
      customerEnvUsed: false,
    }))
    expect(message).toMatch(/in-house Environment block is missing Password/)
  })

  it('ignores In-house and Password lines that live only inside an HTML comment', () => {
    const markdown = [
      '## Investigation result',
      '**Result:** Reproduced in-house. This is **not a proven regression**.',
      '### Environment and fixture',
      '<!--',
      inhouseBlock({
        url: 'https://comment-only.example/MicroStrategyLibrary',
        project: 'Wrong Project',
        user: 'wrong',
        password: '<password from the ticket>',
      }),
      '-->',
      inhouseBlock(),
      '### Detailed reproduction steps',
      '1. Replay.',
    ].join('\n')
    expect(() => assertEnvironmentLogins({
      markdown,
      reproStatus: reproducedStatus([INHOUSE]),
      customerEnvUsed: false,
    })).not.toThrow()
  })

  it('rejects customerEnvUsed without a ticket-env login', () => {
    expect(() => assertEnvironmentLogins({
      markdown: commentWithEnvironment(inhouseBlock()),
      reproStatus: reproducedStatus([INHOUSE]),
      customerEnvUsed: true,
    })).toThrow(/ticket-env/i)
  })

  it('rejects a ticket-env comment block without a ticket-env login', () => {
    expect(() => assertEnvironmentLogins({
      markdown: commentWithEnvironment(inhouseBlock(), ticketBlock({ password: 'CustPass456' })),
      reproStatus: reproducedStatus([INHOUSE]),
      customerEnvUsed: false,
    })).toThrow(/ticket-env Environment block is present without a ticket-env login/)
  })
})

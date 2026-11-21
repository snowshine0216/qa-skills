import { describe, expect, it } from 'vitest'
import { TICKET_FIELDS, linkHosts, textErrors, ticketErrors } from '../../lib/file/ticket.mjs'

const ticket = (over = {}) => ({
  summary: 'Report Editor: File menu has no Close item',
  description: 'The File menu of the report editor lists no Close item.',
  steps: '1. Open the report as the test user\n2. Click File',
  expected: 'Close is listed',
  actual: 'Close is missing',
  environment: 'Library web, Chrome, build 11.4.0300',
  comment: 'Seen again in the 2026-11-19 hand check.',
  ...over,
})

describe('ticketErrors (handoff/jira/<slug>.ticket.json)', () => {
  it('accepts a complete ticket', () => {
    expect(ticketErrors(ticket(), [])).toEqual([])
  })

  it('names every required field', () => {
    expect(TICKET_FIELDS).toEqual(['summary', 'description', 'steps', 'expected', 'actual', 'environment', 'comment'])
  })

  it('refuses a non-object', () => {
    expect(ticketErrors(null, [])).toEqual(['ticket: must be { summary, description, steps, expected, actual, environment, comment }'])
    expect(ticketErrors([], [])).toHaveLength(1)
  })

  it.each(TICKET_FIELDS)('refuses a missing, blank or non-string %s', (field) => {
    expect(ticketErrors(ticket({ [field]: undefined }), [])).toEqual([`${field}: must be non-empty text`])
    expect(ticketErrors(ticket({ [field]: '   ' }), [])).toEqual([`${field}: must be non-empty text`])
    expect(ticketErrors(ticket({ [field]: ['a'] }), [])).toEqual([`${field}: must be non-empty text`])
  })

  it('keeps the summary to one line of at most 255 characters', () => {
    expect(ticketErrors(ticket({ summary: 'a\nb' }), [])).toEqual(['summary: must be one line'])
    expect(ticketErrors(ticket({ summary: 'x'.repeat(256) }), [])).toEqual(['summary: must be at most 255 characters'])
  })

  it.each([
    ['an angle-bracket placeholder', '1. Open <open URL>'],
    ['TODO', 'TODO: write the steps'],
    ['TBD', 'Build TBD'],
    ['FIXME', 'FIXME'],
    ['a template token', 'Log in as {{login}}'],
  ])('refuses %s', (_, text) => {
    expect(ticketErrors(ticket({ steps: text }), [])).toEqual(['steps: contains a template placeholder'])
  })

  it.each(['password: hunter22', 'Password = x', 'pwd: abc', 'passwd=abc'])('refuses a written password (%s)', (text) => {
    expect(ticketErrors(ticket({ environment: text }), [])).toEqual(['environment: writes a password'])
  })

  it.each(['/Users/qa/output/run/hand/x.png', 'see /home/qa/x', 'in /tmp/x', 'C:\\Users\\qa\\x'])('refuses a local file path (%s)', (text) => {
    expect(ticketErrors(ticket({ actual: text }), [])).toEqual(['actual: holds a local file path'])
  })

  it('refuses a secret value, long anywhere and short as a whole token, without echoing it', () => {
    const long = ticketErrors(ticket({ description: 'logged in with Sup3rSecret!' }), ['Sup3rSecret!'])
    expect(long).toEqual(['description: holds a secret value'])
    expect(long.join(' ')).not.toContain('Sup3rSecret!')
    expect(ticketErrors(ticket({ actual: 'typed abc then Enter' }), ['abc'])).toEqual(['actual: holds a secret value'])
    expect(ticketErrors(ticket({ actual: 'the abcdef panel' }), ['abc'])).toEqual([])
  })

  it('reports every bad field', () => {
    expect(ticketErrors(ticket({ summary: '', comment: 'TBD' }), [])).toEqual(['summary: must be non-empty text', 'comment: contains a template placeholder'])
  })
})

describe('textErrors (a composed comment or description)', () => {
  it('applies the same placeholder, password and secret rules to one text', () => {
    expect(textErrors('comment', 'Repro: open the report', [])).toEqual([])
    expect(textErrors('comment', 'Repro: <step>', [])).toEqual(['comment: contains a template placeholder'])
    expect(textErrors('comment', 'password=1', [])).toEqual(['comment: writes a password'])
    expect(textErrors('comment', 'with s3cret-value', ['s3cret-value'])).toEqual(['comment: holds a secret value'])
  })
})

// Security L8: a password written as prose, more local-path shapes.
describe('ticketErrors: prose passwords and local paths (L8)', () => {
  it.each(['the password is S3cret-Pw-42', 'Password was hunter22', 'logged in with password "abc"', 'using password Abc123!', 'the passcode is 4711'])('refuses a written password (%s)', (text) => {
    expect(ticketErrors(ticket({ environment: text }), [])).toEqual(['environment: writes a password'])
  })

  it.each(['the password is rejected', 'the password field is empty', 'Password is required', 'The password was not accepted', 'enter the password and log in', 'enter the password 3 times', 'the password (masked) is shown'])('accepts prose about a password (%s)', (text) => {
    expect(ticketErrors(ticket({ actual: text }), [])).toEqual([])
  })

  it.each(['/var/folders/xy/T/shot.png', 'see ~/Work/qa-runs/x.html', 'on /Volumes/data/run', 'tool at /opt/homebrew/bin/x'])('refuses a local file path (%s)', (text) => {
    expect(ticketErrors(ticket({ actual: text }), [])).toEqual(['actual: holds a local file path'])
  })
})

// Security M5: the ticket text is agent-written from product-shaped input: links only to the case's Library host, its
// Jenkins host and the Jira host; no Jira mentions.
describe('ticketErrors: links and mentions (M5)', () => {
  const hosts = ['strategyagile.atlassian.net', 'lib.example.com', 'ci.example']

  it('accepts links to the allowed hosts (any case, port or path)', () => {
    const text = 'See https://lib.example.com:8443/MicroStrategyLibrary/app and HTTPS://CI.EXAMPLE/job/J/812/ and https://strategyagile.atlassian.net/browse/BCIN-1'
    expect(ticketErrors(ticket({ description: text }), [], hosts)).toEqual([])
  })

  it.each([
    ['another host', 'details at https://evil.example.net/x'],
    ['a look-alike host', 'see https://lib.example.com.evil.net/x'],
    ['user info before the host', 'see https://lib.example.com@evil.net/x'],
    ['a Jira wiki link', '[click here|http://evil.example.net]'],
    ['a markdown link', '[docs](https://evil.example.net/a)'],
    ['a javascript: link', '[x](javascript:alert(1))'],
    ['a mailto: link', 'write to mailto:someone@example.net'],
  ])('refuses %s', (_, text) => {
    expect(ticketErrors(ticket({ description: text }), [], hosts)).toEqual(['description: links outside the allowed hosts'])
  })

  it('without hosts, only the Jira host is allowed', () => {
    expect(ticketErrors(ticket({ description: 'https://strategyagile.atlassian.net/browse/BCIN-1' }), [])).toEqual([])
    expect(ticketErrors(ticket({ description: 'https://lib.example.com/x' }), [])).toEqual(['description: links outside the allowed hosts'])
  })

  it.each([
    ['an account-id mention', 'cc [~accountid:5b10a2844c20165700ede21g]'],
    ['a user mention', 'cc [~jdoe]'],
    ['an @ mention', '@jdoe please look'],
    ['an @ mention mid-text', 'assigning to (@john.doe) now'],
  ])('refuses %s', (_, text) => {
    expect(ticketErrors(ticket({ comment: text }), [], hosts)).toEqual(['comment: mentions a Jira account'])
  })

  it.each(['WDIO @wdio/cli 8.40', 'mail qa@example.com', 'an @ sign alone'])('accepts %s (no account mention)', (text) => {
    expect(ticketErrors(ticket({ environment: text }), [], hosts)).toEqual([])
  })
})

describe('linkHosts (M5)', () => {
  it('the Jira host, the case Library host (resolved baseUrl) and its Jenkins build host', () => {
    const kase = { baseUrl: { value: 'https://Lib.Example.com:8443/MicroStrategyLibrary/' }, build: { url: 'https://ci.example/job/J/812/' } }
    expect(linkHosts(kase)).toEqual(['strategyagile.atlassian.net', 'lib.example.com', 'ci.example'])
  })

  it('an unresolved or malformed URL adds nothing', () => {
    expect(linkHosts({ baseUrl: { value: null }, build: { url: 'not a url' } })).toEqual(['strategyagile.atlassian.net'])
    expect(linkHosts({})).toEqual(['strategyagile.atlassian.net'])
  })
})

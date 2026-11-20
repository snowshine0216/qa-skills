import { describe, expect, it } from 'vitest'
import { TICKET_FIELDS, textErrors, ticketErrors } from '../../lib/file/ticket.mjs'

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

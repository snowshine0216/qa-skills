// skills/fix-tracker/scripts/test/jira.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { botPrEvents, jqlIssueKeys } from '../lib/jira.mjs'

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const read = (f) => readFileSync(join(FIX, f), 'utf8')

describe('botPrEvents', () => {
  it('parses svc-corp-jira-reader PR events from issue view --comments', () => {
    const run = () => read('jira-bot-comments.txt')
    const events = botPrEvents('BCIN-8897', 50, run)
    expect(events.some((e) => e.repo === 'mstr-modules/react-object-browser' && e.number === 457 && e.action === 'merged')).toBe(true)
    expect(events.some((e) => e.repo === 'mstr-modules/react-report-editor' && e.number === 1584)).toBe(true)
  })
})

describe('jqlIssueKeys', () => {
  it('returns issue keys from a JQL plain search', () => {
    const search = () => 'BCIN-8897\nBCIN-9001\n'
    expect(jqlIssueKeys('labels = fix-tracker', search)).toEqual({ keys: ['BCIN-8897', 'BCIN-9001'], error: null })
  })
  it('is advisory: swallows a search error into { keys: [], error }', () => {
    const search = () => { throw new Error('jira 400') }
    const r = jqlIssueKeys('bad jql', search)
    expect(r.keys).toEqual([])
    expect(r.error).toContain('jira 400')
  })
})

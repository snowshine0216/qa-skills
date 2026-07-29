// The migration CLI's rendering, tested as a pure function over one move.
//
// The note is the only thing a reader gets to explain an undERived run id, and
// it used to say "no run.json" for every fallback regardless of cause. On
// qa-browser-test that is wrong 20 times out of 20: run.json is present and
// carries started_at, and the missing field is run_key.
import { describe, it, expect } from 'vitest'
import { formatIdSourceNote, parseArgs } from '../cli/migrateRuns.mjs'
import { FALLBACK_ID_REASONS } from '../migrationPlan.mjs'

describe('formatIdSourceNote', () => {
  it('says nothing when the id came from run.json', () => {
    expect(formatIdSourceNote({ idSource: 'run_json', idReason: null })).toBe('')
  })

  it('names an absent run.json', () => {
    const note = formatIdSourceNote({ idSource: 'directory_name', idReason: 'no_run_json' })
    expect(note).toContain('no run.json')
  })

  it('says a run.json could not be read rather than that there is none', () => {
    const note = formatIdSourceNote({ idSource: 'directory_name', idReason: 'unreadable_run_json' })
    expect(note).toMatch(/could not be read|unreadable/i)
    expect(note).not.toContain('no run.json')
  })

  it('names a missing run_key rather than blaming run.json — the qa-browser-test case', () => {
    const note = formatIdSourceNote({ idSource: 'directory_name', idReason: 'no_run_key' })
    expect(note).toContain('run_key')
    expect(note).not.toContain('no run.json')
  })

  it('distinguishes a missing started_at from an unusable one', () => {
    const missing = formatIdSourceNote({ idSource: 'directory_name', idReason: 'no_started_at' })
    const unusable = formatIdSourceNote({ idSource: 'directory_name', idReason: 'unformattable_started_at' })
    expect(missing).toContain('started_at')
    expect(unusable).toContain('started_at')
    expect(missing).not.toBe(unusable)
  })

  // A reason the planner can emit but the renderer has no phrasing for would
  // print `undefined` to an operator, so the two lists are pinned together.
  it('has a distinct phrasing for every reason the planner can emit', () => {
    const notes = FALLBACK_ID_REASONS.map((idReason) =>
      formatIdSourceNote({ idSource: 'directory_name', idReason }))
    expect(notes.every((note) => note && !note.includes('undefined'))).toBe(true)
    expect(new Set(notes).size).toBe(FALLBACK_ID_REASONS.length)
  })

  it('falls back to a legible note rather than undefined on an unknown reason', () => {
    const note = formatIdSourceNote({ idSource: 'directory_name', idReason: 'something_new' })
    expect(note).toContain('something_new')
    expect(note).not.toContain('undefined')
  })
})

describe('parseArgs', () => {
  it('defaults to qa-plan-orchestrator and to a dry run', () => {
    expect(parseArgs([])).toEqual({ skill: 'qa-plan-orchestrator', apply: false })
  })

  it('takes the skill as a parameter — qa-browser-test is a first-class caller', () => {
    expect(parseArgs(['--skill', 'qa-browser-test'])).toEqual({ skill: 'qa-browser-test', apply: false })
  })

  it('requires --apply to migrate', () => {
    expect(parseArgs(['--apply']).apply).toBe(true)
  })

  it('rejects an unknown option rather than ignoring it', () => {
    expect(parseArgs(['--wat']).error).toContain('--wat')
  })
})

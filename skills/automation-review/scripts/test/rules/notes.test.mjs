import { describe, it, expect } from 'vitest'
import { NOTE_VARS, fillNote, noteVariables, unknownVariables } from '../../lib/rules/notes.mjs'

describe('note templates', () => {
  it('has a fixed variable list', () => {
    expect(NOTE_VARS).toEqual(['job', 'build', 'tcId', 'jobState', 'retry', 'signal.id', 'signal.evidence', 'unresolved.console', 'children'])
  })

  it('lists the variables a template uses and the unknown ones', () => {
    expect(noteVariables('Job {jobState}; see {signal.evidence} and {jobState}')).toEqual(['jobState', 'signal.evidence'])
    expect(unknownVariables('host {baseUrl} {job}')).toEqual(['baseUrl'])
  })

  it('fills every variable', () => {
    expect(fillNote('Job {jobState}; no completed build.', { jobState: 'not-built' })).toEqual({ ok: true, text: 'Job not-built; no completed build.' })
  })

  it('a variable without a value is an error, never a leftover {var}', () => {
    expect(fillNote('Console unreadable: {unresolved.console}.', {})).toEqual({ ok: false, error: 'note variable {unresolved.console} has no value' })
  })

  it('does not re-expand braces inside a filled value', () => {
    expect(fillNote('{children}', { children: 'A {job}' })).toEqual({ ok: true, text: 'A {job}' })
  })
})

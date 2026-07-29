// run.json read/merge/write transitions, against a real temp run directory.
//
// The read is meant to THROW — a resume that cannot read its own manifest has
// nothing to resume from, and swallowing that would continue against invented
// state. What it must not do is throw ANONYMOUSLY: BCIN-8194's phase-7 resume
// halted 23 ms in with a naked `SyntaxError: Unexpected end of JSON input`, no
// path and no next action, while every other halt in that run named a file.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { markPhase, readRunJson, writeRunJson } from '../lib/runManifestState.mjs'

let runDir

beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'gap-miner-manifest-')) })
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

describe('readRunJson', () => {
  it('round-trips a manifest through writeRunJson', () => {
    writeRunJson(runDir, { schema_version: 1, phases: { phase0: 'complete' } })
    expect(readRunJson(runDir)).toEqual({ schema_version: 1, phases: { phase0: 'complete' } })
  })

  it('names the file it could not parse, not merely that parsing failed', () => {
    writeFileSync(join(runDir, 'run.json'), '{"phases": {"phase0": "compl')

    expect(() => readRunJson(runDir)).toThrow(/run\.json/)
    expect(() => readRunJson(runDir)).toThrow(/not parsable JSON/)
  })

  // A dispatched step that has not written yet, versus a write that was cut
  // off. Same halt, different fix.
  it('separates an empty manifest from a truncated one', () => {
    writeFileSync(join(runDir, 'run.json'), '')

    expect(() => readRunJson(runDir)).toThrow(/is empty/)
  })

  // Still a SyntaxError: callers classify parse failures with `instanceof`, and
  // attribution is added to that error rather than swapped for another type.
  it('throws a SyntaxError so existing parse-failure classification still matches', () => {
    writeFileSync(join(runDir, 'run.json'), 'not json')

    expect(() => readRunJson(runDir)).toThrow(SyntaxError)
  })

  it('lets an absent manifest throw ENOENT rather than inventing a state to resume from', () => {
    expect(() => readRunJson(runDir)).toThrow(/ENOENT/)
  })
})

describe('markPhase', () => {
  it('merges one phase without disturbing the others', () => {
    writeRunJson(runDir, { schema_version: 1, phases: { phase0: 'complete', phase1: 'pending' } })
    markPhase(runDir, 'phase1', 'complete')

    expect(readRunJson(runDir).phases).toEqual({ phase0: 'complete', phase1: 'complete' })
  })

  it('propagates an unreadable manifest by path rather than writing over it', () => {
    writeFileSync(join(runDir, 'run.json'), '{"phases": {"phase0": "compl')

    expect(() => markPhase(runDir, 'phase1', 'complete')).toThrow(/run\.json/)
  })
})

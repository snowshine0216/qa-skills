// `corrections add`: the --reason free text is cleaned like a note before it is saved.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { correctionsCommand } from '../../lib/cli/correctionsCommand.mjs'
import { readCorrections } from '../../../../../lib/scorecard-ledger/correctionsFile.mjs'

const now = () => '2026-11-22T03:00:00.000Z'

describe('corrections add (reason text)', () => {
  let dir
  let paths
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'corrections-command-'))
    paths = { corrections: join(dir, 'corrections.jsonl') }
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  const add = (reason) => correctionsCommand(paths, ['add', '--row', 'defect:BCIN-1', '--set', 'verdict=real', '--reason', reason], now)

  it('drops bidi and zero-width marks and normalizes line endings in the saved reason', () => {
    expect(add('config\u202e issue\u200b\r\nseen').exitCode).toBe(0)
    expect(readCorrections(paths.corrections).corrections.map((c) => c.reason)).toEqual(['config issue\nseen'])
  })

  it('refuses a reason of only invisible marks and writes nothing', () => {
    expect(add('\u200b\u2066')).toMatchObject({ exitCode: 1, error: 'INVALID_CORRECTION' })
    expect(readCorrections(paths.corrections).corrections).toEqual([])
  })
})

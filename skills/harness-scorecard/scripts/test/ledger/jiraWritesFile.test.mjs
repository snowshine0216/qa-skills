import { appendFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appendJiraWrite, readJiraWrites } from '../../lib/ledger/jiraWritesFile.mjs'

const record = (overrides = {}) => ({ at: '2026-11-17T00:00:00.000Z', key: 'BCIN-7', label: 'ai-missed', ok: true, code: null, ...overrides })

describe('jira-writes.jsonl (real temp dir)', () => {
  let dir, file

  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'harness-scorecard-jw-')); file = join(dir, 'sub', 'jira-writes.jsonl') })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('a missing file reads as no writes', () => {
    expect(readJiraWrites(file)).toEqual([])
  })

  it('appends records (creating the folder) and reads them back in order', () => {
    appendJiraWrite(file, record())
    appendJiraWrite(file, record({ key: 'BCIN-8', ok: false, code: 'AUTH' }))
    expect(readJiraWrites(file)).toEqual([record(), record({ key: 'BCIN-8', ok: false, code: 'AUTH' })])
  })

  it('skips blank, unparsable and malformed lines', () => {
    appendJiraWrite(file, record())
    appendFileSync(file, '\nnot json\n{"key":7,"ok":true}\n{"key":"BCIN-9"}\nnull\n', 'utf8')
    appendJiraWrite(file, record({ key: 'BCIN-10' }))
    expect(readJiraWrites(file).map((r) => r.key)).toEqual(['BCIN-7', 'BCIN-10'])
  })
})

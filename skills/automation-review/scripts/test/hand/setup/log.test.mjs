// hand/<slug>/setup.log.json ({ recipe, status, at } only) and the created-app ids (SPEC-hand-check F1).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SETUP_LOG, SETUP_STATE, appendSetupLog, readSetupState, writeSetupState } from '../../../lib/hand/setup/log.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'setup-log-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('setup log', () => {
  it('appends { recipe, status, at } entries and nothing else', async () => {
    await appendSetupLog(dir, { recipe: 'custom-app.create', status: 'ok', at: '2026-11-20T01:00:00Z', token: 'T' })
    await appendSetupLog(dir, { recipe: 'custom-app.delete', status: 'delete 500', at: '2026-11-20T01:05:00Z' })
    expect(SETUP_LOG).toBe('setup.log.json')
    expect(JSON.parse(readFileSync(join(dir, SETUP_LOG), 'utf8'))).toEqual([
      { recipe: 'custom-app.create', status: 'ok', at: '2026-11-20T01:00:00Z' },
      { recipe: 'custom-app.delete', status: 'delete 500', at: '2026-11-20T01:05:00Z' },
    ])
  })

  it('keeps the account role word (F1d) and drops anything else in its place', async () => {
    await appendSetupLog(dir, { recipe: 'custom-app.create', status: 'ok', at: 'a', account: 'setup account' })
    await appendSetupLog(dir, { recipe: 'custom-app.create', status: 'ok', at: 'b', account: 'case account' })
    await appendSetupLog(dir, { recipe: 'custom-app.create', status: 'ok', at: 'c', account: 'mstr1' })
    expect(JSON.parse(readFileSync(join(dir, SETUP_LOG), 'utf8')).map((e) => e.account)).toEqual(['setup account', 'case account', undefined])
  })

  it('starts over from a log that is not a JSON list', async () => {
    writeFileSync(join(dir, SETUP_LOG), 'garbage')
    await appendSetupLog(dir, { recipe: 'custom-app.create', status: 'ok', at: 'now' })
    expect(JSON.parse(readFileSync(join(dir, SETUP_LOG), 'utf8'))).toHaveLength(1)
  })
})

describe('setup state', () => {
  it('is empty when missing and round-trips the created / deleted ids', async () => {
    expect(await readSetupState(dir)).toEqual({ created: [], deleted: [] })
    await writeSetupState(dir, { created: ['A'], deleted: [] })
    expect(SETUP_STATE).toBe('setup.ids.json')
    expect(await readSetupState(dir)).toEqual({ created: ['A'], deleted: [] })
  })
})

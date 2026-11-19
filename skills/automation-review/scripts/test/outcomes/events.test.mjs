import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { appendOutcomes, eventKey, freshEvents, outcomesPath, parseOutcomes, readOutcomes } from '../../lib/outcomes/events.mjs'

const RUN_1 = 'reporteditor:2026-11-18'
const KEY = 'wdio-jenkins:Menubar:TC85654'
const CALL = `${RUN_1}:${KEY}`

const base = (over) => ({ apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: KEY, settles: CALL, observedAt: '2026-11-19T05:00:00Z', source: { kind: 'test', ref: 't' }, ...over })
const clearance = (over = {}) => base({
  event: 'clearance',
  value: { call: CALL, failRun: RUN_1, passRun: 'reporteditor:2026-11-19', failCommit: null, passCommit: null, specChanged: null, productVersion: { from: null, to: null }, attribution: null },
  ...over,
})
const hand = (verdict = 'FAIL PRODUCT', when = '2026-11-18') => base({ event: 'hand-verdict', value: { verdict, when } })
const promoted = (ref = 'K-0007') => base({ event: 'known-promoted', value: { ref } })

let root
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'ar-outcomes-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const put = (text) => {
  mkdirSync(dirname(outcomesPath(root)), { recursive: true })
  writeFileSync(outcomesPath(root), text)
}
const lines = () => readFileSync(outcomesPath(root), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))

describe('outcomesPath', () => {
  it('sits next to known-issues.json and approvals.jsonl in the data root', () => {
    expect(outcomesPath('/data')).toBe('/data/output/automation-review/registry/outcomes.jsonl')
  })
})

describe('eventKey / freshEvents (pure dedupe)', () => {
  it('one clearance per call, one promotion per (TC, ref), one hand verdict per (call, verdict, day)', () => {
    expect(eventKey(clearance())).toBe(eventKey(clearance({ observedAt: '2026-11-20T05:00:00Z' })))
    expect(eventKey(promoted('K-0007'))).not.toBe(eventKey(promoted('K-0008')))
    expect(eventKey(hand('PASS'))).not.toBe(eventKey(hand('FAIL PRODUCT')))
    expect(eventKey(hand('PASS', '2026-11-18'))).not.toBe(eventKey(hand('PASS', '2026-11-19')))
  })

  it('drops records already present and repeats inside the batch', () => {
    expect(freshEvents([clearance()], [clearance(), hand(), hand()])).toEqual([hand()])
  })
})

describe('parseOutcomes (pure)', () => {
  it('reads valid lines, skipping blank ones', () => {
    expect(parseOutcomes(`${JSON.stringify(hand())}\n\n${JSON.stringify(clearance())}\n`)).toEqual({ ok: true, outcomes: [hand(), clearance()] })
  })
  it('names every invalid line by number', () => {
    const out = parseOutcomes(`${JSON.stringify(hand())}\nnot json\n${JSON.stringify(hand('maybe'))}\n`)
    expect(out.ok).toBe(false)
    expect(out.errors).toEqual([expect.stringMatching(/^outcomes\.jsonl:L2: not JSON/), expect.stringMatching(/^outcomes\.jsonl:L3: value\.verdict/)])
  })
})

describe('readOutcomes', () => {
  it('a missing file is no outcomes', async () => {
    expect(await readOutcomes(root)).toEqual({ ok: true, exists: false, path: outcomesPath(root), outcomes: [] })
  })
  it('an invalid file is an error naming the path', async () => {
    put('{"kind":"Outcome"}\n')
    const out = await readOutcomes(root)
    expect(out).toMatchObject({ ok: false, path: outcomesPath(root) })
    expect(out.errors[0]).toMatch(/^outcomes\.jsonl:L1: /)
  })
})

describe('appendOutcomes (append-only, 0600, deduplicated)', () => {
  it('creates the file 0600 and appends one line per new event', async () => {
    const out = await appendOutcomes(root, [clearance(), hand()])
    expect(out).toEqual({ ok: true, path: outcomesPath(root), appended: 2, skipped: 0 })
    expect(lines()).toEqual([clearance(), hand()])
    expect(statSync(outcomesPath(root)).mode & 0o777).toBe(0o600)
  })

  it('appending the same events again adds nothing; earlier lines are kept byte for byte', async () => {
    await appendOutcomes(root, [clearance()])
    const before = readFileSync(outcomesPath(root), 'utf8')
    const out = await appendOutcomes(root, [clearance({ observedAt: '2026-11-21T00:00:00Z' }), promoted()])
    expect(out).toMatchObject({ ok: true, appended: 1, skipped: 1 })
    expect(readFileSync(outcomesPath(root), 'utf8').startsWith(before)).toBe(true)
    expect(lines()).toEqual([clearance(), promoted()])
  })

  it('a file without a final newline gets one before the new line; a wider mode is narrowed to 0600', async () => {
    put(JSON.stringify(hand()))
    chmodSync(outcomesPath(root), 0o644)
    await appendOutcomes(root, [promoted()])
    expect(lines()).toEqual([hand(), promoted()])
    expect(statSync(outcomesPath(root)).mode & 0o777).toBe(0o600)
  })

  it('an invalid record or an invalid file writes nothing', async () => {
    const bad = await appendOutcomes(root, [hand('maybe')])
    expect(bad.ok).toBe(false)
    expect(bad.errors[0]).toMatch(/^outcome\[0\]: value\.verdict/)
    put('garbage\n')
    const broken = await appendOutcomes(root, [hand()])
    expect(broken).toMatchObject({ ok: false, path: outcomesPath(root) })
    expect(readFileSync(outcomesPath(root), 'utf8')).toBe('garbage\n')
  })

  it('nothing new → no write at all (the file is not even created)', async () => {
    expect(await appendOutcomes(root, [])).toEqual({ ok: true, path: outcomesPath(root), appended: 0, skipped: 0 })
    expect(() => statSync(outcomesPath(root))).toThrow()
  })
})

describe('appendOutcomes under the data-root registry lock', () => {
  it('concurrent appends of the same event write it once', async () => {
    const outs = await Promise.all(Array.from({ length: 6 }, () => appendOutcomes(root, [hand()])))
    expect(lines()).toHaveLength(1)
    expect(outs.map((o) => o.appended).reduce((a, b) => a + b, 0)).toBe(1)
  })
})

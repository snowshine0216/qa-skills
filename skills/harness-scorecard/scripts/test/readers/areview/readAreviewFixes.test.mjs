import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readAreview } from '../../../lib/readers/areview/index.mjs'
import { makeRoot, registryFile, writeJson, writeLines } from './fixtureRoot.mjs'
import { draftPr, failedCiRerun, failedLocalRed, fixOpened } from './fixFixtures.mjs'

const READ_AT = '2026-11-22T12:00:00.000Z'
const roots = []
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))
const newRoot = () => {
  const root = makeRoot()
  roots.push(root)
  return root
}

const fixDir = (root, f) => join(root, 'output', 'automation-review', ...f.runId.split(':'), 'handoff', 'fix')
const folderRef = (f) => `automation-review/${f.runId.replace(':', '/')}/handoff/fix/${f.slug}`

/** Writes the fixture's fix folder, result file and packet as automation-review lays them out. */
const writeFix = (root, f) => {
  const dir = fixDir(root, f)
  Object.entries(f.files).forEach(([name, value]) => writeJson(join(dir, f.slug, name), value))
  if (f.result) writeJson(join(dir, `${f.slug}.result.json`), f.result)
  if (f.packet) writeJson(join(dir, `${f.slug}.json`), f.packet)
  return f
}

const fixRows = (out) => out.rows.filter((r) => r.lane === 'fix')
const fixReceipt = (out) => out.receipts.find((r) => r.sourceId === 'areview-fix')

describe('readAreview: automation-review fix folders', () => {
  it('reads each fix folder into one fix row of origin areview, with fix-opened outcomes from the registry', () => {
    const root = newRoot()
    const [red, ci, draft] = [failedLocalRed(), failedCiRerun(), draftPr()].map((f) => writeFix(root, f))
    writeLines(registryFile(root, 'outcomes.jsonl'), [fixOpened(draft.caseId)])
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(fixRows(out).map((r) => [r.id, r.source.kind, r.source.ref, r.facts.ending])).toEqual([
      ['fix:areview:TC90192_04:2026-11-21', 'areview-fix', folderRef(ci), 'failed'],
      ['fix:areview:TC97485_18:2026-11-21', 'areview-fix', folderRef(red), 'failed'],
      ['fix:areview:TC99187_04:2026-11-22', 'areview-fix', folderRef(draft), 'draft-pr'],
    ])
    expect(fixRows(out)[2].facts.pr).toBe('mstr-kiai/web-dossier#25300')
    expect(fixRows(out)[0].source.hash).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(fixReceipt(out)).toMatchObject({ status: 'ok', itemsRead: 3, quarantined: [] })
  })

  it('a handoff packet with no fix folder and no result is not an attempt', () => {
    const root = newRoot()
    const f = failedLocalRed()
    writeJson(join(fixDir(root, f), `${f.slug}.json`), f.packet)
    writeFileSync(join(fixDir(root, f), `${f.slug}.md`), '# packet\n')
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(fixRows(out)).toEqual([])
    expect(fixReceipt(out)).toMatchObject({ status: 'ok', itemsRead: 0 })
  })

  it('an unreadable file is quarantined (the receipt partial) and the row is built without it', () => {
    const root = newRoot()
    const f = writeFix(root, draftPr())
    writeFileSync(join(fixDir(root, f), f.slug, 'work', 'safety_scan.json'), '{ not json')
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(fixRows(out)[0].facts.risky).toEqual([])
    expect(fixReceipt(out)).toMatchObject({
      status: 'partial', itemsRead: 1,
      quarantined: [{ ref: `output/${folderRef(f)}/work/safety_scan.json`, reason: 'NOT_JSON', detail: null, kind: 'fix' }],
    })
    expect(out.quarantine).toContainEqual(expect.objectContaining({ kind: 'fix', reason: 'NOT_JSON' }))
  })

  it('a symlinked fix folder is not followed', () => {
    const root = newRoot()
    const f = failedLocalRed()
    const elsewhere = join(root, 'elsewhere')
    Object.entries(f.files).forEach(([name, value]) => writeJson(join(elsewhere, name), value))
    mkdirSync(fixDir(root, f), { recursive: true })
    symlinkSync(elsewhere, join(fixDir(root, f), f.slug))
    expect(fixRows(readAreview({ dataRoot: root, readAt: READ_AT }))).toEqual([])
  })

  it('with no output/automation-review the fix receipt is unavailable', () => {
    expect(fixReceipt(readAreview({ dataRoot: newRoot(), readAt: READ_AT }))).toMatchObject({ status: 'unavailable', itemsRead: 0 })
  })
})

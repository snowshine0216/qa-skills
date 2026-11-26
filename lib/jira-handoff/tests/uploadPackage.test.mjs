import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readLedger } from '../ledger.mjs'
import { timeStamp } from '../names.mjs'
import { PLAN_EXCLUDES } from '../packageRules.mjs'
import { packageProblem, uniqueName, uploadPackage } from '../uploadPackage.mjs'

const fakeJira = ({ attach = { ok: true }, comment = { ok: true, id: 'c1' } } = {}) => {
  const calls = []
  return {
    calls,
    attach: async (key, file) => (calls.push(['attach', key, file]), attach),
    comment: async (key, doc) => (calls.push(['comment', key, doc]), comment),
  }
}

const setup = () => {
  const src = mkdtempSync(join(tmpdir(), 'up-'))
  writeFileSync(join(src, 'test-plan.md'), 'plan')
  mkdirSync(join(src, 'jira'))
  return { src, packageDir: join(src, 'jira') }
}

const request = (over) => ({
  key: 'BCIN-1', event: 'frozen', fileName: 'BCIN-1-qa-plan-frozen-x.zip', rootName: 'BCIN-1',
  rules: PLAN_EXCLUDES, commentDoc: ({ file }) => ({ type: 'doc', file }), now: () => new Date('2026-11-26T10:00:00Z'), ...over,
})

describe('uploadPackage', () => {
  it('zips, attaches, comments and records the upload', async () => {
    const { src, packageDir } = setup()
    const jira = fakeJira()
    const out = await uploadPackage({ jira, ...request({ sourceDir: src, packageDir }) })
    expect(out).toMatchObject({ status: 'uploaded', file: 'BCIN-1-qa-plan-frozen-x.zip', files: 1, commentId: 'c1' })
    expect(existsSync(join(packageDir, 'BCIN-1-qa-plan-frozen-x.zip'))).toBe(true)
    expect(jira.calls.map((c) => c[0])).toEqual(['attach', 'comment'])
    expect(jira.calls[1][2]).toEqual({ type: 'doc', file: 'BCIN-1-qa-plan-frozen-x.zip' })
    expect(await readLedger(packageDir)).toEqual([expect.objectContaining({ event: 'frozen', commentId: 'c1', at: '2026-11-26T10:00:00.000Z' })])
  })

  it('does not upload the same content twice, even after a session stamp', async () => {
    const { src, packageDir } = setup()
    await uploadPackage({ jira: fakeJira(), ...request({ sourceDir: src, packageDir }) })
    const jira = fakeJira()
    writeFileSync(join(src, 'trace.jsonl'), '{"stage":"owner-review"}\n')
    mkdirSync(join(src, 'receipts'))
    writeFileSync(join(src, 'receipts', 'session-1.json'), '{}')
    const again = await uploadPackage({ jira, ...request({ sourceDir: src, packageDir, fileName: 'other.zip' }) })
    expect(again).toMatchObject({ status: 'unchanged', file: 'BCIN-1-qa-plan-frozen-x.zip' })
    expect(jira.calls).toEqual([])
  })

  it('uploads again under a new name once the content changes', async () => {
    const { src, packageDir } = setup()
    await uploadPackage({ jira: fakeJira(), ...request({ sourceDir: src, packageDir }) })
    writeFileSync(join(src, 'test-plan.md'), 'plan v2')
    const out = await uploadPackage({ jira: fakeJira(), ...request({ sourceDir: src, packageDir }) })
    expect(out).toMatchObject({ status: 'uploaded', file: `BCIN-1-qa-plan-frozen-x-${timeStamp(new Date('2026-11-26T10:00:00Z'))}.zip` })
  })

  it('dry run writes nothing and calls nothing', async () => {
    const { src, packageDir } = setup()
    const jira = fakeJira()
    const out = await uploadPackage({ jira, ...request({ sourceDir: src, packageDir, dryRun: true }) })
    expect(out).toMatchObject({ status: 'dry-run', files: 1, comment: true })
    expect(jira.calls).toEqual([])
    expect(await readLedger(packageDir)).toEqual([])
    expect(existsSync(join(packageDir, 'BCIN-1-qa-plan-frozen-x.zip'))).toBe(false)
  })

  it('a failed attach is reported and records nothing', async () => {
    const { src, packageDir } = setup()
    const out = await uploadPackage({ jira: fakeJira({ attach: { ok: false, reason: 'no' } }), ...request({ sourceDir: src, packageDir }) })
    expect(out).toEqual(expect.objectContaining({ status: 'failed', step: 'attach', reason: 'no' }))
    expect(await readLedger(packageDir)).toEqual([])
  })

  it('a failed comment keeps the attachment; a re-run retries only the comment', async () => {
    const { src, packageDir } = setup()
    const first = await uploadPackage({ jira: fakeJira({ comment: { ok: false, reason: 'down' } }), ...request({ sourceDir: src, packageDir }) })
    expect(first).toMatchObject({ status: 'failed', step: 'comment', reason: 'down' })
    const jira = fakeJira()
    const retry = await uploadPackage({ jira, ...request({ sourceDir: src, packageDir }) })
    expect(retry).toMatchObject({ status: 'uploaded', commentId: 'c1' })
    expect(jira.calls.map((c) => c[0])).toEqual(['comment'])
  })

  it('without a comment builder it only attaches', async () => {
    const { src, packageDir } = setup()
    const jira = fakeJira()
    const out = await uploadPackage({ jira, ...request({ sourceDir: src, packageDir, commentDoc: null }) })
    expect(out).toMatchObject({ status: 'uploaded', commentId: null })
    expect(jira.calls.map((c) => c[0])).toEqual(['attach'])
  })

  it('refuses a folder holding a secret and sends nothing', async () => {
    const { src, packageDir } = setup()
    writeFileSync(join(src, 'requests.jsonl'), '{"headers":{"x-mstr-authtoken":"5kd8s0aa1b2c"}}\n')
    const jira = fakeJira()
    const out = await uploadPackage({ jira, ...request({ sourceDir: src, packageDir }) })
    expect(out).toMatchObject({ status: 'refused', secrets: [{ file: 'requests.jsonl', found: ['x-mstr-authtoken'] }] })
    expect(jira.calls).toEqual([])
  })

  it('refuses a package over the size limit', async () => {
    const { src, packageDir } = setup()
    const out = await uploadPackage({ jira: fakeJira(), ...request({ sourceDir: src, packageDir, maxBytes: 2 }) })
    expect(out).toMatchObject({ status: 'refused' })
    expect(out.reason).toMatch(/over the/)
  })
})

describe('packageProblem / uniqueName', () => {
  it('an empty folder is refused', () => {
    expect(packageProblem([], 10)).toMatchObject({ status: 'refused', reason: 'nothing to package' })
  })
  it('keeps a fresh name and stamps a used one', () => {
    const at = new Date(2026, 10, 26, 9, 7)
    expect(uniqueName('a.zip', [], at)).toBe('a.zip')
    expect(uniqueName('a.zip', [{ file: 'a.zip' }], at)).toBe('a-20261126-0907.zip')
  })
})

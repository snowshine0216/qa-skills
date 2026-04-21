import { describe, it, expect } from 'vitest'
import { runGuardrails, builtInChecks } from '../guardrails.mjs'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function tmpRun() {
  const d = mkdtempSync(join(tmpdir(), 'gr-'))
  return d
}

describe('runGuardrails', () => {
  it('runs each check and returns normalized results', async () => {
    const specs = [
      { id: 'pass', check: () => ({ ok: true }) },
      { id: 'fail', check: () => ({ ok: false, failure: 'nope' }) },
    ]
    const results = await runGuardrails({ specs, ctx: {} })
    expect(results).toEqual([
      { id: 'pass', ok: true },
      { id: 'fail', ok: false, failure: 'nope' },
    ])
  })

  it('treats thrown errors as failures with the error message', async () => {
    const specs = [{ id: 'throws', check: () => { throw new Error('boom') } }]
    const [r] = await runGuardrails({ specs, ctx: {} })
    expect(r).toEqual({ id: 'throws', ok: false, failure: 'boom' })
  })

  it('accepts async checks', async () => {
    const specs = [{ id: 'async', check: async () => ({ ok: true }) }]
    const [r] = await runGuardrails({ specs, ctx: {} })
    expect(r.ok).toBe(true)
  })

  it('passes ctx to each check', async () => {
    let seen
    const specs = [{ id: 'inspect', check: (ctx) => { seen = ctx; return { ok: true } } }]
    await runGuardrails({ specs, ctx: { runDir: '/tmp/x', featureId: 'F1' } })
    expect(seen).toEqual({ runDir: '/tmp/x', featureId: 'F1' })
  })

  it('returns empty array for empty specs', async () => {
    const results = await runGuardrails({ specs: [], ctx: {} })
    expect(results).toEqual([])
  })

  it('fails loudly if a check returns a non-object', async () => {
    const specs = [{ id: 'bad', check: () => true }]
    const [r] = await runGuardrails({ specs, ctx: {} })
    expect(r.ok).toBe(false)
    expect(r.failure).toMatch(/must return/i)
  })
})

describe('builtInChecks', () => {
  it('fileExists — true when file present', async () => {
    const dir = tmpRun()
    writeFileSync(join(dir, 'plan.md'), 'x')
    const r = await builtInChecks.fileExists({ path: 'plan.md' })({ runDir: dir })
    expect(r.ok).toBe(true)
  })

  it('fileExists — false when absent, with path in failure', async () => {
    const dir = tmpRun()
    const r = await builtInChecks.fileExists({ path: 'missing.md' })({ runDir: dir })
    expect(r.ok).toBe(false)
    expect(r.failure).toMatch(/missing.md/)
  })

  it('nonEmptyFile — fails on 0-byte files', async () => {
    const dir = tmpRun()
    writeFileSync(join(dir, 'empty.md'), '')
    const r = await builtInChecks.nonEmptyFile({ path: 'empty.md' })({ runDir: dir })
    expect(r.ok).toBe(false)
  })

  it('nonEmptyFile — passes when bytes > 0', async () => {
    const dir = tmpRun()
    writeFileSync(join(dir, 'x.md'), 'content')
    const r = await builtInChecks.nonEmptyFile({ path: 'x.md' })({ runDir: dir })
    expect(r.ok).toBe(true)
  })

  it('containsSections — reports which section headings are missing', async () => {
    const dir = tmpRun()
    writeFileSync(join(dir, 'doc.md'), '## Alpha\ncontent\n')
    const r = await builtInChecks.containsSections({
      path: 'doc.md',
      sections: ['## Alpha', '## Beta'],
    })({ runDir: dir })
    expect(r.ok).toBe(false)
    expect(r.failure).toContain('## Beta')
    expect(r.failure).not.toContain('## Alpha')
  })

  it('jsonValid — passes on valid JSON', async () => {
    const dir = tmpRun()
    writeFileSync(join(dir, 'x.json'), JSON.stringify({ a: 1 }))
    const r = await builtInChecks.jsonValid({ path: 'x.json' })({ runDir: dir })
    expect(r.ok).toBe(true)
  })

  it('jsonValid — fails on invalid JSON', async () => {
    const dir = tmpRun()
    writeFileSync(join(dir, 'x.json'), '{not-json')
    const r = await builtInChecks.jsonValid({ path: 'x.json' })({ runDir: dir })
    expect(r.ok).toBe(false)
    expect(r.failure).toMatch(/parse/i)
  })

  it('bannedPhrases — fails when any banned phrase appears', async () => {
    const dir = tmpRun()
    writeFileSync(join(dir, 'draft.md'), 'TODO fill this in')
    const r = await builtInChecks.bannedPhrases({ path: 'draft.md', phrases: ['TODO', 'FIXME'] })({ runDir: dir })
    expect(r.ok).toBe(false)
    expect(r.failure).toMatch(/TODO/)
  })

  it('bannedPhrases — passes when none of the banned phrases match', async () => {
    const dir = tmpRun()
    writeFileSync(join(dir, 'draft.md'), 'Legitimate plan content')
    const r = await builtInChecks.bannedPhrases({ path: 'draft.md', phrases: ['TODO', 'FIXME'] })({ runDir: dir })
    expect(r.ok).toBe(true)
  })

  it('lineCountAtLeast — fails below threshold', async () => {
    const dir = tmpRun()
    mkdirSync(join(dir, 'sub'), { recursive: true })
    writeFileSync(join(dir, 'sub', 'x.md'), 'one\n')
    const r = await builtInChecks.lineCountAtLeast({ path: 'sub/x.md', min: 5 })({ runDir: dir })
    expect(r.ok).toBe(false)
  })
})

// T13-07 R4 hardening 3 and 4: the collected bytes are the checked bytes, and an unexpected I/O error
// leaves no staging dir and no empty raw/rca/<KEY>/ behind and is raised, never reported as a refusal.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const hooks = vi.hoisted(() => ({ afterFdRead: null, rename: null }))
vi.mock('node:fs', async importOriginal => {
  const fs = await importOriginal()
  const readFileSync = (...args) => {
    const bytes = fs.readFileSync(...args)
    if (typeof args[0] === 'number') hooks.afterFdRead?.()
    return bytes
  }
  const renameSync = (...args) => (hooks.rename ?? fs.renameSync)(...args)
  return { ...fs, default: { ...fs, readFileSync, renameSync }, readFileSync, renameSync }
})
const { collect } = await import('../../lib/ingest/rawCollector.mjs')

const KEY = 'QAC-90001'
const META = { issueKey: KEY, jiraCommentId: '1000001', approvalRef: 'rca-bot-chat:msg-0001', approvedAt: '2026-10-20T10:00:00+08:00' }
const RCA = '# RCA QAC-90001\n\n## 1. Summary\nSynthetic Customer Co.\n'
let root, outputDir, rawDir, runDir
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'rca-source-io-'))
  outputDir = join(root, 'output')
  rawDir = join(root, 'knowledge', 'raw')
  runDir = join(outputDir, 'rca', KEY)
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'meta.json'), JSON.stringify(META))
  writeFileSync(join(runDir, 'rca.md'), RCA)
})
afterEach(() => {
  hooks.afterFdRead = null
  hooks.rename = null
  rmSync(root, { recursive: true, force: true })
})

it('writes the bytes that were checked, even when rca.md changes on disk after the check', async () => {
  let reads = 0
  hooks.afterFdRead = () => { if (++reads === 2) writeFileSync(join(runDir, 'rca.md'), 'changed after the secret scan\n') }
  const result = await collect(outputDir, 'rca', KEY, rawDir)
  expect(result.collected).toHaveLength(2)
  expect(readFileSync(join(rawDir, 'rca', KEY, META.jiraCommentId, 'rca.md'), 'utf8')).toBe(RCA)
})

it('an I/O error while writing is raised, not refused, and leaves no staging dir or empty key dir', async () => {
  hooks.rename = () => { throw Object.assign(new Error('EIO: simulated rename failure'), { code: 'EIO' }) }
  await expect(collect(outputDir, 'rca', KEY, rawDir)).rejects.toThrow('EIO: simulated rename failure')
  expect(existsSync(join(rawDir, 'rca', KEY))).toBe(false)
})

it('an I/O error keeps earlier revisions of the key and removes only the staging dir', async () => {
  const earlier = join(rawDir, 'rca', KEY, '1000000')
  mkdirSync(earlier, { recursive: true })
  writeFileSync(join(earlier, 'rca.md'), RCA)
  hooks.rename = () => { throw Object.assign(new Error('EIO: simulated rename failure'), { code: 'EIO' }) }
  await expect(collect(outputDir, 'rca', KEY, rawDir)).rejects.toThrow('EIO')
  const { readdirSync } = await vi.importActual('node:fs')
  expect(readdirSync(join(rawDir, 'rca', KEY))).toEqual(['1000000'])
})

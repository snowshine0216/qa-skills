// T13-07 (#1036): the `rca` collect source. An approved, posted RCA (output/rca/<KEY>/rca.md + meta.json)
// is copied into knowledge/raw/rca/<KEY>/<jiraCommentId>/. Synthetic keys, ids and names only.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { collect } from '../../lib/ingest/rawCollector.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const KEY = 'QAC-90001'
const META = { issueKey: KEY, jiraCommentId: '1000001', approvalRef: 'rca-bot-chat:msg-0001', approvedAt: '2026-10-20T10:00:00+08:00' }
const { jiraCommentId: _id, ...noCommentId } = META
const { approvalRef: _ref, ...noApprovalRef } = META
const RCA = '# RCA QAC-90001\n\n## 1. Summary\nReported by Synthetic Customer Co after the 26.10 upgrade.\n\n## 2. Root cause\nA stale cache key.\n'

let root, outputDir, rawDir
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'rca-source-test-'))
  outputDir = join(root, 'output')
  rawDir = join(root, 'knowledge', 'raw')
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

function writeRun({ meta = META, rca = RCA, extra = {} } = {}) {
  const runDir = join(outputDir, 'rca', KEY)
  mkdirSync(runDir, { recursive: true })
  if (meta !== null) writeFileSync(join(runDir, 'meta.json'), typeof meta === 'string' ? meta : JSON.stringify(meta, null, 2))
  if (rca !== null) writeFileSync(join(runDir, 'rca.md'), rca)
  for (const [name, content] of Object.entries(extra)) {
    mkdirSync(join(runDir, name, '..'), { recursive: true })
    writeFileSync(join(runDir, name), content)
  }
  return runDir
}
const revisionDir = (commentId = META.jiraCommentId) => join(rawDir, 'rca', KEY, commentId)
const bytesOf = dir => Object.fromEntries(readdirSync(dir).sort().map(name => [name, readFileSync(join(dir, name), 'utf8')]))

describe('rca collect source', () => {
  it('copies rca.md and meta.json of an approved, posted RCA into raw/rca/<KEY>/<jiraCommentId>/', async () => {
    const runDir = writeRun({ extra: { 'notes.md': '# draft notes\n', 'context/jira.md': '# jira dump\n' } })
    const result = await collect(outputDir, 'rca', KEY, rawDir)
    expect(result.warnings).toEqual([])
    expect(result.collected.sort()).toEqual([join(revisionDir(), 'meta.json'), join(revisionDir(), 'rca.md')])
    // Only the two contract files are taken, byte for byte; draft notes and context stay behind.
    expect(bytesOf(revisionDir())).toEqual({ 'meta.json': readFileSync(join(runDir, 'meta.json'), 'utf8'), 'rca.md': RCA })
    expect(readdirSync(join(rawDir, 'rca', KEY))).toEqual([META.jiraCommentId])
  })

  it('lets customer names through unchanged: only the existing secret scan applies', async () => {
    writeRun()
    await collect(outputDir, 'rca', KEY, rawDir)
    expect(readFileSync(join(revisionDir(), 'rca.md'), 'utf8')).toContain('Synthetic Customer Co')
  })

  const REFUSED = [
    ['meta.json is missing', { meta: null }, /meta\.json is missing/],
    ['meta.json is not JSON', { meta: '{"issueKey":' }, /meta\.json is not parseable JSON/],
    ['meta.json is not an object', { meta: '["x"]' }, /meta\.json must be a JSON object/],
    ['jiraCommentId is missing', { meta: noCommentId }, /jiraCommentId/],
    ['jiraCommentId is empty', { meta: { ...META, jiraCommentId: '' } }, /jiraCommentId/],
    ['jiraCommentId is a number, not a string', { meta: { ...META, jiraCommentId: 1000001 } }, /jiraCommentId/],
    ['jiraCommentId is not a plain id (path traversal)', { meta: { ...META, jiraCommentId: '../1000001' } }, /jiraCommentId/],
    ['approvalRef is missing', { meta: noApprovalRef }, /approvalRef/],
    ['approvalRef is blank', { meta: { ...META, approvalRef: '   ' } }, /approvalRef/],
    ['issueKey names another issue', { meta: { ...META, issueKey: 'QAC-90002' } }, /issueKey/],
    ['approvedAt is missing', { meta: { ...META, approvedAt: undefined } }, /approvedAt/],
    ['approvedAt is not an instant with a zone', { meta: { ...META, approvedAt: '2026-10-20 10:00' } }, /approvedAt/],
    ['rca.md is missing', { rca: null }, /rca\.md/],
    ['rca.md is blank', { rca: '  \n' }, /rca\.md/],
    ['rca.md carries a secret', { rca: `${RCA}\nRepro: password: Fixture123\n` }, /secret/],
    ['meta.json carries a secret', { meta: { ...META, approvalRef: 'msg?token=abc123' } }, /secret/],
  ]
  it.each(REFUSED)('refuses the RCA when %s and writes nothing', async (_name, run, reason) => {
    writeRun(run)
    const result = await collect(outputDir, 'rca', KEY, rawDir)
    expect(result.collected).toEqual([])
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toMatch(/^Refused rca\/QAC-90001: /)
    expect(result.warnings[0]).toMatch(reason)
    expect(existsSync(join(rawDir, 'rca'))).toBe(false)
  })

  it('re-collecting the same comment id is a no-op', async () => {
    writeRun()
    await collect(outputDir, 'rca', KEY, rawDir)
    const before = bytesOf(revisionDir())
    const mtime = statSync(join(revisionDir(), 'rca.md')).mtimeMs
    const again = await collect(outputDir, 'rca', KEY, rawDir)
    expect(again.collected).toEqual([])
    expect(again.warnings).toEqual([`Already collected rca/${KEY}/${META.jiraCommentId}; nothing changed`])
    expect(bytesOf(revisionDir())).toEqual(before)
    expect(statSync(join(revisionDir(), 'rca.md')).mtimeMs).toBe(mtime)
    expect(readdirSync(join(rawDir, 'rca', KEY))).toEqual([META.jiraCommentId])
  })

  it('a new comment id is a new revision dir; the earlier one is kept', async () => {
    writeRun()
    await collect(outputDir, 'rca', KEY, rawDir)
    const revised = `${RCA}\n## 3. Correction\nA second, approved comment.\n`
    writeRun({ meta: { ...META, jiraCommentId: '1000002', approvalRef: 'rca-bot-chat:msg-0002' }, rca: revised })
    const second = await collect(outputDir, 'rca', KEY, rawDir)
    expect(second.collected).toHaveLength(2)
    expect(readdirSync(join(rawDir, 'rca', KEY)).sort()).toEqual(['1000001', '1000002'])
    expect(readFileSync(join(revisionDir('1000001'), 'rca.md'), 'utf8')).toBe(RCA)
    expect(readFileSync(join(revisionDir('1000002'), 'rca.md'), 'utf8')).toBe(revised)
  })

  it('refuses different content under an already collected comment id and never overwrites it', async () => {
    writeRun()
    await collect(outputDir, 'rca', KEY, rawDir)
    writeRun({ rca: `${RCA}\nedited after posting\n` })
    const result = await collect(outputDir, 'rca', KEY, rawDir)
    expect(result.collected).toEqual([])
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toMatch(/^Refused rca\/QAC-90001: .*1000001.*already collected with different content/)
    expect(readFileSync(join(revisionDir(), 'rca.md'), 'utf8')).toBe(RCA)
  })

  it('refuses a meta.json-only change under an already collected comment id and keeps the original', async () => {
    writeRun()
    await collect(outputDir, 'rca', KEY, rawDir)
    const original = readFileSync(join(revisionDir(), 'meta.json'), 'utf8')
    writeRun({ meta: { ...META, approvalRef: 'rca-bot-chat:msg-0099' } })
    const result = await collect(outputDir, 'rca', KEY, rawDir)
    expect(result.collected).toEqual([])
    expect(result.warnings).toEqual([expect.stringMatching(/^Refused rca\/QAC-90001: .*1000001.*already collected with different content/)])
    expect(readFileSync(join(revisionDir(), 'meta.json'), 'utf8')).toBe(original)
  })

  it('reports a missing run dir like the other sources', async () => {
    const result = await collect(outputDir, 'rca', KEY, rawDir)
    expect(result).toEqual({ collected: [], warnings: [`No output found for rca/${KEY}: directory not found`] })
  })
})

describe('run.sh collect --source rca (CLI)', () => {
  const CMD = fileURLToPath(new URL('../../lib/ingest/cmd-collect.mjs', import.meta.url))
  const run = () => spawnSync(process.execPath, [CMD, join(root, 'knowledge'), '--source', 'rca', '--run', KEY],
    { encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, OUTPUT_DIR_OVERRIDE: outputDir } })

  it('collects into the revision dir and prints the compile advisory', () => {
    writeRun()
    const result = run()
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(`[collect] Collected 2 files from rca/${KEY}`)
    expect(result.stdout).toContain(`raw/rca/${KEY}/${META.jiraCommentId}/rca.md`)
    expect(existsSync(join(revisionDir(), 'meta.json'))).toBe(true)
  })

  it('a refused RCA exits non-zero with the reason, so the RCA bot cannot report it as collected', () => {
    writeRun({ meta: noApprovalRef })
    const result = run()
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/Refused rca\/QAC-90001: .*approvalRef/)
    expect(existsSync(join(rawDir, 'rca'))).toBe(false)
  })

  it('the usage lists rca as a source', () => {
    const result = spawnSync(process.execPath, [CMD, '--help'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(result.stdout).toMatch(/--source <skill>.*\brca\b/)
  })
})

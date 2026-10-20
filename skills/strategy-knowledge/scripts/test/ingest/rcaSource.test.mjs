// T13-07 (#1036): the `rca` collect source. An approved, posted RCA (output/rca/<KEY>/rca.md + meta.json)
// is copied into knowledge/raw/rca/<KEY>/<jiraCommentId>/. Synthetic keys, ids and names only.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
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

// Synthetic secret shapes, built at run time.
const SECRET_SHAPES = [
  ['a GitHub token', `ghp_${'x'.repeat(36)}`],
  ['a Slack bot token', `xoxb-${'1'.repeat(12)}-fixture`],
  ['an AWS access key id', `AKIA${'X'.repeat(16)}`],
  ['a JWT', `eyJ${'a'.repeat(12)}.eyJ${'b'.repeat(12)}.${'c'.repeat(12)}`],
  ['a private key block', '-----BEGIN RSA PRIVATE KEY-----'],
  ['a URL with user and password', 'https://builder:Fixture123@ci.example.test/job/7/'],
  ['a prefixed password assignment', 'WEB_SERVER_PASSWORD=Fixture123'],
  ['a --password flag with a space', '--password Fixture123'],
]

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
    // R4 hardening 6: a 'T' instant without a zone, an impossible calendar date, an impossible time.
    ['approvedAt has no zone', { meta: { ...META, approvedAt: '2026-10-20T10:00:00' } }, /approvedAt/],
    ['approvedAt is an impossible date', { meta: { ...META, approvedAt: '2026-02-30T10:00:00+08:00' } }, /approvedAt/],
    ['approvedAt is an impossible time', { meta: { ...META, approvedAt: '2026-10-20T25:00:00+08:00' } }, /approvedAt/],
    // R4 hardening 5: one comment has one id; no zero or zero-padded ids, at most 20 digits.
    ['jiraCommentId is 0', { meta: { ...META, jiraCommentId: '0' } }, /jiraCommentId/],
    ['jiraCommentId is zero-padded', { meta: { ...META, jiraCommentId: '00001000001' } }, /jiraCommentId/],
    ['jiraCommentId has 21 digits', { meta: { ...META, jiraCommentId: `1${'0'.repeat(20)}` } }, /jiraCommentId/],
    // R4 hardening 2: only the four contract keys.
    ['meta.json has an unknown key', { meta: { ...META, customerEmail: 'someone@synthetic.example' } },
      /^Refused rca\/QAC-90001: meta\.json allows only issueKey, jiraCommentId, approvalRef, approvedAt$/],
    ['rca.md is missing', { rca: null }, /rca\.md/],
    ['rca.md is blank', { rca: '  \n' }, /rca\.md/],
    ['rca.md carries a secret', { rca: `${RCA}\nRepro: password: Fixture123\n` }, /secret/],
    ['rca.md carries a secret only the customer-defect scan knows', { rca: `${RCA}\nRepro: client_secret: Fixture123\n` }, /secret-scan-failed/],
    ['meta.json carries a secret', { meta: { ...META, approvalRef: 'msg?token=abc123' } }, /secret/],
    // R4 hardening 1: secret shapes the customer-defect scan misses, in rca.md and in meta.json values.
    ...SECRET_SHAPES.map(([name, value]) => [`rca.md carries ${name}`, { rca: `${RCA}\nRepro: ${value}\n` }, /secret-scan-failed/]),
    ...SECRET_SHAPES.map(([name, value]) => [`meta.json approvalRef carries ${name}`, { meta: { ...META, approvalRef: `chat ${value}` } }, /secret-scan-failed/]),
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

  it('refuses a missing run dir (R4 hardening 7: like any refused RCA)', async () => {
    const result = await collect(outputDir, 'rca', KEY, rawDir)
    expect(result).toEqual({ collected: [], refused: true,
      warnings: [`Refused rca/${KEY}: output/rca/${KEY} not found (nothing approved to collect)`] })
  })

  it('accepts a 20-digit comment id and an RCA that only mentions passwords and tokens as words', async () => {
    const id = `1${'0'.repeat(19)}`
    writeRun({ meta: { ...META, jiraCommentId: id }, rca: `${RCA}\nThe password field and token expiry were not involved.\n` })
    const result = await collect(outputDir, 'rca', KEY, rawDir)
    expect(result).toMatchObject({ refused: false, warnings: [] })
    expect(readdirSync(join(rawDir, 'rca', KEY))).toEqual([id])
  })

  it('returns the compile run path <KEY>/<commentId> for the advisory (review B1)', async () => {
    writeRun()
    expect(await collect(outputDir, 'rca', KEY, rawDir)).toMatchObject({ compileRun: `${KEY}/${META.jiraCommentId}` })
  })

  // R4 hardening 3: symlinks are refused at the source and at the destination; nothing is written.
  const SYMLINKS = [
    ['rca.md', () => { writeRun({ rca: null }); writeFileSync(join(root, 'elsewhere.md'), RCA); symlinkSync(join(root, 'elsewhere.md'), join(outputDir, 'rca', KEY, 'rca.md')) }],
    ['meta.json', () => { writeRun({ meta: null }); writeFileSync(join(root, 'elsewhere.json'), JSON.stringify(META)); symlinkSync(join(root, 'elsewhere.json'), join(outputDir, 'rca', KEY, 'meta.json')) }],
    ['the run dir', () => { const real = writeRun(); const moved = join(root, 'real-run'); mkdirSync(moved); for (const name of ['rca.md', 'meta.json']) writeFileSync(join(moved, name), readFileSync(join(real, name))); rmSync(real, { recursive: true }); symlinkSync(moved, real) }],
  ]
  it.each(SYMLINKS)('refuses a symlinked %s and writes nothing', async (name, arrange) => {
    arrange()
    const result = await collect(outputDir, 'rca', KEY, rawDir)
    expect(result).toMatchObject({ collected: [], refused: true })
    expect(result.warnings[0]).toMatch(/symlink/)
    expect(existsSync(join(rawDir, 'rca'))).toBe(false)
  })

  it('refuses a symlinked raw/rca destination and writes nothing through it', async () => {
    writeRun()
    const outside = join(root, 'outside')
    mkdirSync(outside)
    mkdirSync(rawDir, { recursive: true })
    symlinkSync(outside, join(rawDir, 'rca'))
    const result = await collect(outputDir, 'rca', KEY, rawDir)
    expect(result).toMatchObject({ collected: [], refused: true })
    expect(result.warnings[0]).toMatch(/symlink/)
    expect(readdirSync(outside)).toEqual([])
  })

  it('clears a stale staging dir left by a dead process before collecting (R4 hardening 4)', async () => {
    writeRun()
    const stale = join(rawDir, 'rca', KEY, `${META.jiraCommentId}.collecting-99999`)
    mkdirSync(stale, { recursive: true })
    writeFileSync(join(stale, 'rca.md'), 'half')
    const result = await collect(outputDir, 'rca', KEY, rawDir)
    expect(result.collected).toHaveLength(2)
    expect(readdirSync(join(rawDir, 'rca', KEY))).toEqual([META.jiraCommentId])
  })
})

describe('run.sh collect --source rca (CLI)', () => {
  const CMD = fileURLToPath(new URL('../../lib/ingest/cmd-collect.mjs', import.meta.url))
  const run = () => spawnSync(process.execPath, [CMD, join(root, 'knowledge'), '--source', 'rca', '--run', KEY],
    { encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, OUTPUT_DIR_OVERRIDE: outputDir } })

  it('collects into the revision dir and prints the compile advisory for that revision (review B1)', () => {
    writeRun()
    const result = run()
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(`[collect] Collected 2 files from rca/${KEY}`)
    expect(result.stdout).toContain(`raw/rca/${KEY}/${META.jiraCommentId}/rca.md`)
    expect(result.stdout).toContain(`run.sh compile --source rca --run ${KEY}/${META.jiraCommentId}\n`)
    expect(existsSync(join(revisionDir(), 'meta.json'))).toBe(true)
  })

  it('a missing output/rca/<KEY> exits 1 (R4 hardening 7)', () => {
    const result = run()
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/Refused rca\/QAC-90001: output\/rca\/QAC-90001 not found/)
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

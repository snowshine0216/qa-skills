import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { readGrok } from '../../../lib/readers/grok/index.mjs'

const summary = (date, ids) => JSON.stringify({ date, overall: { jobs: 5, passed: 4, failed: 1, notAssessed: 0 }, classifications: [{ class: 'Possible prod failure', view: 'LibraryHome', job: 'JOB_A', buildNumber: 3, testIds: ids }] })
const handReport = (date) => `# HAND-REPORT ${date}\n\n**When:** ${date}\n\n| Case | IDs | Verdict | Notes |\n|---|---|---|---|\n| A | TC1001_01 | **FAIL PRODUCT** | filed BCIN-10526 |\n`

describe('readGrok (real temp folders and a real archive)', () => {
  let root, extractRoot
  const write = (rel, body) => { mkdirSync(join(root, rel, '..'), { recursive: true }); writeFileSync(join(root, rel), body) }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'hs-grok-root-'))
    extractRoot = mkdtempSync(join(tmpdir(), 'hs-grok-extract-'))
    write('20261106-afternoon/afternoon-review-2026-11-06-summary.json', summary('2026-11-06', ['TC1001_01']))
    write('aft1106/afternoon-review-2026-11-06-summary.json', summary('2026-11-06', ['TC1001_01']))  // duplicate content
    write('20261106-afternoon/HAND-REPORT.md', handReport('2026-11-06'))
    write('rfv-20261107/REPORT.md', '| Ticket | Result |\n|---|---|\n| BCIN-1 | PASS |\n')
    write('20261106-afternoon/evidence/TC1001_01/01.png', 'png')
    const packed = join(root, 'pack-src')
    mkdirSync(join(packed, 'old'), { recursive: true })
    writeFileSync(join(packed, 'old', 'afternoon-review-2026-10-20-summary.json'), summary('2026-10-20', ['TC2002_01']))
    execFileSync('tar', ['-czf', join(root, '20261020-afternoon.tgz'), '-C', packed, '.'], { timeout: SMALL_BINARY_TIMEOUT_MS })
    rmSync(packed, { recursive: true })
    const shots = join(root, 'shots-src')
    mkdirSync(shots)
    writeFileSync(join(shots, 'a.png'), 'png')
    execFileSync('tar', ['-czf', join(root, 'shots.tgz'), '-C', shots, '.'], { timeout: SMALL_BINARY_TIMEOUT_MS })
    rmSync(shots, { recursive: true })
  })
  afterEach(() => { rmSync(root, { recursive: true, force: true }); rmSync(extractRoot, { recursive: true, force: true }) })

  it('reads folders and review-bearing archives, de-duplicates identical files, and skips verification reports', () => {
    const out = readGrok({ root, extractRoot, readAt: '2026-11-14T10:00:00Z' })
    const tcRows = out.rows.filter((r) => r.lane === 'pipeline-tc').map((r) => [r.date, r.facts.tc, r.facts.triage, r.facts.hand])
    expect(tcRows).toEqual([['2026-10-20', 'TC2002_01', 'possible-prod', null], ['2026-11-06', 'TC1001_01', 'possible-prod', 'product']])
    expect(out.notes).toMatchObject({ duplicates: 1, verificationReports: 1, archives: { extracted: 1, noReviewFiles: 1, rejected: 0 } })
    expect(out.rows.find((r) => r.facts.tc === 'TC2002_01').source.ref).toBe('20261020-afternoon.tgz!./old/afternoon-review-2026-10-20-summary.json')
    expect(out.jiraKeyCandidates).toContain('BCIN-10526')
  })

  it('emits one receipt per Grok source with counts and day counts for health', () => {
    const out = readGrok({ root, extractRoot, readAt: '2026-11-14T10:00:00Z' })
    const byId = Object.fromEntries(out.receipts.map((r) => [r.sourceId, r]))
    expect(byId['grok-summary-json']).toMatchObject({ status: 'ok', itemsRead: 2 })
    expect(byId['grok-summary-json'].dayCounts.map((d) => d.date)).toEqual(['2026-10-20', '2026-11-06'])
    expect(byId['grok-hand-report']).toMatchObject({ status: 'ok', itemsRead: 1 })
    expect(byId['grok-fix-artifacts']).toMatchObject({ itemsRead: 0 })
  })

  it('re-reading produces identical rows (stable ids and content)', () => {
    const first = readGrok({ root, extractRoot, readAt: '2026-11-14T10:00:00Z' })
    const second = readGrok({ root, extractRoot, readAt: '2026-11-15T10:00:00Z' })
    expect(second.rows.map((r) => [r.id, r.facts])).toEqual(first.rows.map((r) => [r.id, r.facts]))
    expect(second.notes.archives.reused).toBe(1)
  })

  it('a summary file with broken JSON is quarantined and makes its receipt partial', () => {
    write('20261108-afternoon/afternoon-review-2026-11-08-summary.json', '{ not json')
    const out = readGrok({ root, extractRoot, readAt: '2026-11-14T10:00:00Z' })
    expect(out.quarantine).toContainEqual({ ref: '20261108-afternoon/afternoon-review-2026-11-08-summary.json', reason: 'INVALID_JSON', detail: null })
    expect(out.receipts.find((r) => r.sourceId === 'grok-summary-json').status).toBe('partial')
    expect(existsSync(join(root, '20261108-afternoon'))).toBe(true)
  })

  it('reads consolidated review pages; a .prior page is superseded and skipped', () => {
    const page = (cls, id) => `<html><body><div>Overall 59 jobs Passed 58 Failed 1 Unstable 0 Not assessed 0</div><h2>Summary by classification</h2>
      <table><tr><th>Class</th><th>View</th><th>Job</th><th>Failure</th><th>IDs</th></tr><tr><td>${cls}</td><td>LibraryHome</td><td>JOB_B #9</td><td>x</td><td>${id}</td></tr></table></body></html>`
    write('review-html/afternoon-review-2026-11-10.html', page('Script failure', 'TC3003_01'))
    write('review-html/reporteditor-review-2026-11-05.prior.html', page('Possible prod failure', 'TC4004_01'))
    const out = readGrok({ root, extractRoot, readAt: '2026-11-14T00:00:00Z' })
    const tcs = out.rows.filter((r) => r.lane === 'pipeline-tc').map((r) => [r.facts.tc, r.facts.triage, r.source.kind])
    expect(tcs).toContainEqual(['TC3003_01', 'script', 'grok-review-html'])
    expect(tcs.map(([tc]) => tc)).not.toContain('TC4004_01')
    expect(out.notes).toMatchObject({ superseded: 1, files: expect.objectContaining({ 'review-html': 1 }) })
    const receipt = out.receipts.find((r) => r.sourceId === 'grok-summary-json')
    expect(receipt.dayCounts).toContainEqual(expect.objectContaining({ date: '2026-11-10', group: 'Afternoon', failed: 1 }))
  })

  it('skips automation-review publish copies (review-html/areview-*.html) and counts them in the receipt notes', () => {
    const page = `<html><body><div>Overall 2 jobs Passed 1 Failed 1 Unstable 0 Not assessed 0</div><h2>Summary by classification</h2>
      <table><tr><th>Class</th><th>View</th><th>Job</th><th>Failure</th><th>IDs</th></tr><tr><td>POSSIBLE PROD</td><td>ReportEditor</td><td>JOB_C #4</td><td>x</td><td>TC5005_01</td></tr></table></body></html>`
    write('review-html/areview-reporteditor-2026-11-19.html', page)
    write('review-html/areview-reporteditor-2026-11-18-1a2b3c4d.prior.html', page)
    const out = readGrok({ root, extractRoot, readAt: '2026-11-14T00:00:00Z' })
    expect(out.rows.map((r) => r.facts.tc)).not.toContain('TC5005_01')
    expect(out.quarantine).toEqual([])
    expect(out.notes.areviewPublishCopies).toBe(2)
    const receipt = out.receipts.find((r) => r.sourceId === 'grok-summary-json')
    expect(receipt.status).toBe('ok')
    expect(receipt.warnings.filter((w) => w.reason === 'areview-publish-copy')).toEqual([
      { ref: 'review-html/areview-reporteditor-2026-11-18-1a2b3c4d.prior.html', reason: 'areview-publish-copy' },
      { ref: 'review-html/areview-reporteditor-2026-11-19.html', reason: 'areview-publish-copy' },
    ])
  })

  it('a counts-only summary does not mark its source partial when the same day has a review page', () => {
    write('20261110-afternoon/afternoon-review-2026-11-10-summary.json', JSON.stringify({ date: '2026-11-10', overall: { jobs: 59, passed: 58, failed: 1, notAssessed: 0 } }))
    const before = readGrok({ root, extractRoot, readAt: '2026-11-14T00:00:00Z' }).receipts.find((r) => r.sourceId === 'grok-summary-json')
    expect(before.warnings).toContainEqual(expect.objectContaining({ reason: 'COUNTS_ONLY' }))
    write('review-html/afternoon-review-2026-11-10.html', '<table><tr><th>Class</th><th>Job</th><th>IDs</th></tr><tr><td>image</td><td>J #1</td><td>TC5005_01</td></tr></table>')
    const after = readGrok({ root, extractRoot, readAt: '2026-11-14T00:00:00Z' }).receipts.find((r) => r.sourceId === 'grok-summary-json')
    expect(after.warnings).not.toContainEqual(expect.objectContaining({ reason: 'COUNTS_ONLY' }))
  })
})

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { publishBody, publishRun } from '../../lib/runstate/publishPhase.mjs'

const HTML = '<p>page</p>\n'
const sha = createHash('sha256').update(HTML).digest('hex')
const RUN = Object.freeze({ runId: 'afternoon:2026-11-18', profile: 'afternoon', reviewDate: '2026-11-18', state: 'rendered', errors: [] })
let root
const ctx = (over = {}) => ({ runDir: root, profile: { id: 'afternoon' }, env: { AUTOMATION_REVIEW_PUBLISH_DIR: join(root, 'pub') }, home: '/Users/u', ...over })

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-publishphase-')))
  writeFileSync(join(root, 'report.html'), HTML)
  writeFileSync(join(root, 'report.sha256'), `${sha}  report.html\n`)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('publishRun', () => {
  it('records the canonical report and ignores the legacy external publish override', async () => {
    const out = await publishRun(ctx(), RUN)
    expect(out).toMatchObject({ failed: false, publish: { path: join(root, 'report.html'), sha256: sha, action: 'canonical' } })
    expect(out.run.publish).toEqual(out.publish)
    expect(publishBody(out)).toEqual({ publish: out.publish })
    expect(existsSync(join(root, 'pub'))).toBe(false)
  })

  it('a canonical checksum mismatch fails, records a run error, and leaves the state unchanged', async () => {
    writeFileSync(join(root, 'report.sha256'), `${'f'.repeat(64)}  report.html\n`)
    const out = await publishRun(ctx(), RUN)
    expect(out.failed).toBe(true)
    expect(out.run.state).toBe('rendered')
    expect(out.run.publish).toMatchObject({ action: 'failed', path: join(root, 'report.html'), sha256: sha, expected: 'f'.repeat(64) })
    expect(out.run.errors[0]).toMatch(/^publish: sha256 mismatch/)
    expect(publishBody(out)).toMatchObject({ exitCode: 2, error: 'PUBLISH_FAILED', message: expect.stringMatching(/sha256 mismatch/) })
  })
})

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
const ctx = (over = {}) => ({ runDir: root, profile: { id: 'afternoon', publish: { copy: true } }, env: { AUTOMATION_REVIEW_PUBLISH_DIR: join(root, 'pub') }, home: '/Users/u', ...over })
const pubPath = () => join(root, 'pub', 'areview-afternoon-2026-11-18.html')

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-publishphase-')))
  writeFileSync(join(root, 'report.html'), HTML)
  writeFileSync(join(root, 'report.sha256'), `${sha}  report.html\n`)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('publishRun', () => {
  it('copies and records { path, sha256, action } on the run', async () => {
    const out = await publishRun(ctx(), RUN)
    expect(out).toMatchObject({ failed: false, publish: { path: pubPath(), sha256: sha, action: 'written' } })
    expect(out.run.publish).toEqual(out.publish)
    expect(publishBody(out)).toEqual({ publish: out.publish })
  })

  it('a dry-run run is never published', async () => {
    const out = await publishRun(ctx(), { ...RUN, dryRun: true })
    expect(out.publish).toEqual({ action: 'skipped', reason: 'dry-run' })
    expect(existsSync(join(root, 'pub'))).toBe(false)
  })

  it('publish.copy false skips', async () => {
    const out = await publishRun(ctx({ profile: { id: 'afternoon', publish: { copy: false } } }), RUN)
    expect(out.publish).toEqual({ action: 'skipped', reason: 'publish.copy is false' })
  })

  it('a checksum mismatch: failed, a run error, the state unchanged, exit 2 in the body', async () => {
    writeFileSync(join(root, 'report.sha256'), `${'f'.repeat(64)}  report.html\n`)
    const out = await publishRun(ctx(), RUN)
    expect(out.failed).toBe(true)
    expect(out.run.state).toBe('rendered')
    expect(out.run.publish).toMatchObject({ action: 'failed', sha256: sha, expected: 'f'.repeat(64) })
    expect(out.run.errors[0]).toMatch(/^publish: sha256 mismatch/)
    expect(publishBody(out)).toMatchObject({ exitCode: 2, error: 'PUBLISH_FAILED', message: expect.stringMatching(/sha256 mismatch/) })
  })
})

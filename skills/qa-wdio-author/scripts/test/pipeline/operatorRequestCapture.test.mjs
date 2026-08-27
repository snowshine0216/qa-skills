import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CAPTURE_FIELD } from '../../../../../lib/run-trace/operatorRequest.mjs'
import { captureOperatorRequest } from '../../lib/pipeline/operatorRequestCapture.mjs'

describe('captureOperatorRequest', () => {
  let dir

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'qa-wdio-request-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('captures a tiny regular request file', async () => {
    const path = join(dir, 'request.txt')
    writeFileSync(path, 'author a folder-filter suite\n')
    const run = { run_id: 'r1' }
    const next = await captureOperatorRequest(run, path)
    expect(next.operator_request.text).toBe('author a folder-filter suite')
    expect(next).not.toHaveProperty(CAPTURE_FIELD)
  })

  it('records a capture gap for an oversize request file and continues', async () => {
    const path = join(dir, 'request.txt')
    writeFileSync(path, 'x'.repeat(17))
    const run = { run_id: 'r1' }
    const next = await captureOperatorRequest(run, path, { maxBytes: 16 })
    expect(next.run_id).toBe('r1')
    expect(next.operator_request).toBeUndefined()
    expect(next[CAPTURE_FIELD].captured).toBe(false)
    expect(next[CAPTURE_FIELD].reason).toMatch(/size|oversize|exceeds/i)
  })

  it('does not throw when the request file is a directory', async () => {
    const next = await captureOperatorRequest({ run_id: 'r1' }, dir)
    expect(next.run_id).toBe('r1')
    expect(next[CAPTURE_FIELD].captured).toBe(false)
  })
})

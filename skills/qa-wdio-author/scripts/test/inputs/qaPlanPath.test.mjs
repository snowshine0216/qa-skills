import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  QA_PLAN_MAX_BYTES,
  qaPlanBasenameError,
  qaPlanPathErrors,
} from '../../lib/inputs/qaPlanPath.mjs'

const REQUIRED = '--qa-plan is required (basename qa_plan_final.md; no default)'
const UNREADABLE = '--qa-plan must exist and be readable'

describe('qaPlanBasenameError', () => {
  it('requires a path with no default', () => {
    expect(qaPlanBasenameError('')).toBe(REQUIRED)
    expect(qaPlanBasenameError('   ')).toBe(REQUIRED)
    expect(qaPlanBasenameError(undefined)).toBe(REQUIRED)
  })

  it('rejects a basename that is not qa_plan_final.md', () => {
    expect(qaPlanBasenameError('/tmp/QA_PLAN_FINAL.md')).toBe(
      '--qa-plan basename must be qa_plan_final.md (got QA_PLAN_FINAL.md)',
    )
    expect(qaPlanBasenameError('/tmp/qa_plan.md')).toBe(
      '--qa-plan basename must be qa_plan_final.md (got qa_plan.md)',
    )
    expect(qaPlanBasenameError('/tmp/test_progress.md')).toBe(
      '--qa-plan basename must be qa_plan_final.md (got test_progress.md)',
    )
  })

  it('accepts the exact basename without touching disk', () => {
    expect(qaPlanBasenameError('/no/such/dir/qa_plan_final.md')).toBe('')
  })
})

describe('qaPlanPathErrors', () => {
  let dir

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'qa-wdio-qa-plan-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('returns the required error when the path is blank', async () => {
    expect(await qaPlanPathErrors('')).toEqual([REQUIRED])
  })

  it('returns the basename error without requiring the file to exist', async () => {
    expect(await qaPlanPathErrors(join(dir, 'qa_plan.md'))).toEqual([
      '--qa-plan basename must be qa_plan_final.md (got qa_plan.md)',
    ])
  })

  it('returns unreadable when the basename is correct but the file is missing', async () => {
    expect(await qaPlanPathErrors(join(dir, 'qa_plan_final.md'))).toEqual([UNREADABLE])
  })

  it('returns unreadable when the path is a directory, not a readable file', async () => {
    const path = join(dir, 'qa_plan_final.md')
    mkdirSync(path)
    expect(await qaPlanPathErrors(path)).toEqual([UNREADABLE])
  })

  it('returns no errors for an existing readable qa_plan_final.md', async () => {
    const path = join(dir, 'qa_plan_final.md')
    writeFileSync(path, '# Feature QA Plan\n')
    expect(await qaPlanPathErrors(path)).toEqual([])
  })

  it('rejects a file larger than the injected size cap', async () => {
    const path = join(dir, 'qa_plan_final.md')
    writeFileSync(path, 'x'.repeat(17))
    const errors = await qaPlanPathErrors(path, { maxBytes: 16 })
    expect(errors.length).toBeGreaterThan(0)
    expect(errors.join('\n')).toMatch(/size|oversize|exceeds/i)
  })

  it('accepts a symlink to a tiny regular qa_plan_final.md', async () => {
    const real = join(dir, 'real.md')
    writeFileSync(real, '# Feature QA Plan\n')
    const path = join(dir, 'qa_plan_final.md')
    symlinkSync(real, path)
    expect(await qaPlanPathErrors(path)).toEqual([])
  })
})

describe('QA_PLAN_MAX_BYTES', () => {
  it('caps operator qa-plan reads at 8 MiB', () => {
    expect(QA_PLAN_MAX_BYTES).toBe(8 * 1024 * 1024)
  })
})

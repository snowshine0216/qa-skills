// S4: `archiveFailedRoundOutputs`' empty catch — the last genuinely SILENT
// site on the post-validation path.
//
// Archiving the rejected round output to `.rejected-<ts>` is what forces the
// next --resume to re-spawn instead of re-validating the identical content
// (Defect B), and the plan counts "rejected-round preservation" as a working
// capability with 4 instances in BCIN-8194. When the rename fails, the round's
// evidence is not preserved AND the resume silently re-validates cached
// content — and, until now, nothing anywhere said so.
import { describe, it, expect } from 'vitest'
import { chmodSync, mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { archiveFailedRoundOutputs, ARCHIVE_STEP } from '../../lib/postValidate/validationRunner.mjs'
import { validateRecord } from '../../../../../lib/run-trace/schema.mjs'

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const archiveSteps = (runDir) => readTrace(runDir).filter((r) => r.kind === 'step' && r.name === ARCHIVE_STEP)

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'fqpo-archive-trace-'))
  try { return await fn(runDir) } finally {
    chmodSync(join(runDir, 'drafts'), 0o755)
    rmSync(runDir, { recursive: true, force: true })
  }
}

// A read-only parent directory is the real failure mode: the file exists and
// is readable, so fileExists passes, and rename() fails with EACCES.
function seedUnrenameableOutput(runDir) {
  const draftsDir = join(runDir, 'drafts')
  mkdirSync(draftsDir, { recursive: true })
  const outputFile = join(draftsDir, 'qa_plan_phase5a_r1.md')
  writeFileSync(outputFile, '# rejected draft\n', 'utf8')
  chmodSync(draftsDir, 0o555)
  return outputFile
}

describe('archiveFailedRoundOutputs — a failed archive is now a record', () => {
  it('records a failed step naming the file and the errno', async () => {
    await withRunDir(async (runDir) => {
      const outputFile = seedUnrenameableOutput(runDir)

      const archived = await archiveFailedRoundOutputs([outputFile], '20260727T000000Z', {
        runDir, phaseId: 'phase5a',
      })

      expect(archived).toEqual([])
      const [record] = archiveSteps(runDir)
      expect(validateRecord(record)).toEqual([])
      expect(record).toMatchObject({ stage: 'phase5a', status: 'failed' })
      expect(record.reason).toContain('qa_plan_phase5a_r1.md')
    })
  })

  it('writes NOTHING on the success path — a working archive is not a finding', async () => {
    await withRunDir(async (runDir) => {
      const draftsDir = join(runDir, 'drafts')
      mkdirSync(draftsDir, { recursive: true })
      const outputFile = join(draftsDir, 'qa_plan_phase5a_r1.md')
      writeFileSync(outputFile, '# rejected draft\n', 'utf8')

      const archived = await archiveFailedRoundOutputs([outputFile], '20260727T000000Z', {
        runDir, phaseId: 'phase5a',
      })

      expect(archived).toEqual([`${outputFile}.rejected-20260727T000000Z`])
      expect(archiveSteps(runDir)).toEqual([])
    })
  })

  it('is byte-identical to the pre-S4 behaviour: still best-effort, still never throws', async () => {
    await withRunDir(async (runDir) => {
      const outputFile = seedUnrenameableOutput(runDir)
      // No context at all — the pre-S4 two-arg call site.
      await expect(archiveFailedRoundOutputs([outputFile], '20260727T000000Z')).resolves.toEqual([])
      expect(existsSync(outputFile)).toBe(true)
      expect(readTrace(runDir)).toEqual([])
    })
  })

  it('keeps archiving the remaining files after one fails', async () => {
    await withRunDir(async (runDir) => {
      const blocked = seedUnrenameableOutput(runDir)
      const okDir = join(runDir, 'context')
      mkdirSync(okDir, { recursive: true })
      const okFile = join(okDir, 'qa_plan_phase5a_r2.md')
      writeFileSync(okFile, '# second\n', 'utf8')

      const archived = await archiveFailedRoundOutputs([blocked, okFile], '20260727T000000Z', {
        runDir, phaseId: 'phase5a',
      })

      expect(archived).toEqual([`${okFile}.rejected-20260727T000000Z`])
      expect(archiveSteps(runDir)).toHaveLength(1)
    })
  })
})

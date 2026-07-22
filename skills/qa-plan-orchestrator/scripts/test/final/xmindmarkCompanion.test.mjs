// Direct unit coverage for writeXmindmarkCompanion (batch-9 Finding 1 — this
// leaf had no test at its own mirrored path; its only exercise was indirectly
// through writeFinalizationCompanions in runPhase7 integration tests, and
// through the facade re-export runPhase.mjs used to carry so refine.mjs's
// dynamic import kept working — see scripts/lib/final/phase7PlanPromotion.test.mjs
// for that companion's own direct coverage). Uses real temp-dir I/O and the
// real xmind/xmindmark converters throughout (no mocking), matching the
// project's I/O-boundary testing convention.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeXmindmarkCompanion } from '../../lib/final/xmindmarkCompanion.mjs'

const PLAN_MD = 'Feature QA Plan\n- EndToEnd\n    * <P1> scenario one\n    * <P2> scenario two\n'

function makeRunDir() {
  return mkdtempSync(join(tmpdir(), 'xmindmark-companion-'))
}

describe('writeXmindmarkCompanion', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('writes qa_plan_final.xmindmark (converted from the final markdown) and the binary .xmind export, returning true', async () => {
    runDir = makeRunDir()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const finalizationRecordPath = join(runDir, 'finalization_record.md')
    const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
    writeFileSync(finalPath, PLAN_MD)
    writeFileSync(finalizationRecordPath, '# Finalization Record\n')

    const result = await writeXmindmarkCompanion(xmindmarkPath, finalPath, finalizationRecordPath, '20260722-000000', runDir)

    expect(result).toBe(true)
    expect(existsSync(xmindmarkPath)).toBe(true)
    const xmindmarkText = readFileSync(xmindmarkPath, 'utf8')
    expect(xmindmarkText).toContain('Feature QA Plan')

    const xmindPath = join(runDir, 'qa_plan_final.xmind')
    expect(existsSync(xmindPath)).toBe(true)
    const xmindBuf = readFileSync(xmindPath)
    // .xmind files are ZIP archives — magic bytes 'PK'.
    expect(xmindBuf[0]).toBe(0x50)
    expect(xmindBuf[1]).toBe(0x4b)
  })

  it('appends an XMindMark companion trailer to the finalization record, naming both artifacts', async () => {
    runDir = makeRunDir()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const finalizationRecordPath = join(runDir, 'finalization_record.md')
    const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
    writeFileSync(finalPath, PLAN_MD)
    writeFileSync(finalizationRecordPath, '# Finalization Record\n\n- Source: /some/draft.md\n')

    await writeXmindmarkCompanion(xmindmarkPath, finalPath, finalizationRecordPath, '20260722-000000', runDir)

    const record = readFileSync(finalizationRecordPath, 'utf8')
    expect(record).toContain('- Source: /some/draft.md') // original content preserved, not overwritten
    expect(record).toContain('## XMindMark companion')
    expect(record).toContain('`qa_plan_final.xmindmark`')
    expect(record).toContain('`qa_plan_final.xmind`')
  })

  it('archives a pre-existing .xmindmark/.xmind pair under archiveTimestamp before writing the fresh ones', async () => {
    runDir = makeRunDir()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const finalizationRecordPath = join(runDir, 'finalization_record.md')
    const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
    const xmindPath = join(runDir, 'qa_plan_final.xmind')
    writeFileSync(finalPath, PLAN_MD)
    writeFileSync(finalizationRecordPath, '# Finalization Record\n')
    writeFileSync(xmindmarkPath, 'stale xmindmark content')
    writeFileSync(xmindPath, 'stale xmind bytes')

    const result = await writeXmindmarkCompanion(xmindmarkPath, finalPath, finalizationRecordPath, '20260722-111111', runDir)

    expect(result).toBe(true)
    expect(readFileSync(join(runDir, 'qa_plan_final_20260722-111111.xmindmark'), 'utf8')).toBe('stale xmindmark content')
    expect(readFileSync(join(runDir, 'qa_plan_final_20260722-111111.xmind'), 'utf8')).toBe('stale xmind bytes')
    // Fresh companion reflects the CURRENT plan, not the stale archived one.
    expect(readFileSync(xmindmarkPath, 'utf8')).toContain('Feature QA Plan')
    expect(readFileSync(xmindmarkPath, 'utf8')).not.toBe('stale xmindmark content')
  })

  it('returns false and logs XMINDMARK_CONVERT_FAILED (no throw) when the source markdown file does not exist', async () => {
    runDir = makeRunDir()
    const finalPath = join(runDir, 'does_not_exist.md')
    const finalizationRecordPath = join(runDir, 'finalization_record.md')
    const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
    writeFileSync(finalizationRecordPath, '# Finalization Record\n')
    const logSpy = []
    const originalLog = console.log
    console.log = (...args) => logSpy.push(args.join(' '))

    try {
      const result = await writeXmindmarkCompanion(xmindmarkPath, finalPath, finalizationRecordPath, '20260722-000000', runDir)
      expect(result).toBe(false)
      expect(logSpy.some((line) => line.includes('XMINDMARK_CONVERT_FAILED'))).toBe(true)
    } finally {
      console.log = originalLog
    }
    expect(existsSync(xmindmarkPath)).toBe(false)
    // The finalization record must be left untouched on failure — no partial trailer.
    expect(readFileSync(finalizationRecordPath, 'utf8')).toBe('# Finalization Record\n')
  })
})

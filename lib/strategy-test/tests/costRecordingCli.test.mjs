import { describe, it, expect } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeTextAtomic } from '../costRecordingCli.mjs'

describe('costRecordingCli atomic writers', () => {
  it('preserves the previous file contents when rename fails', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'strategy-test-atomic-'))
    const reportPath = join(runDir, 'cost_report.md')

    try {
      await writeFile(reportPath, 'old report\n', 'utf8')

      await expect(writeTextAtomic(reportPath, 'new report\n', {
        move: async () => {
          throw new Error('rename failed')
        },
      })).rejects.toThrow('rename failed')

      await expect(readFile(reportPath, 'utf8')).resolves.toBe('old report\n')
      await expect(readFile(`${reportPath}.tmp`, 'utf8')).resolves.toBe('new report\n')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('preserves the previous file contents when the temp write fails', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'strategy-test-atomic-'))
    const reportPath = join(runDir, 'cost_report.md')

    try {
      await writeFile(reportPath, 'old report\n', 'utf8')

      await expect(writeTextAtomic(reportPath, 'new report\n', {
        write: async () => {
          throw new Error('write failed')
        },
      })).rejects.toThrow('write failed')

      await expect(readFile(reportPath, 'utf8')).resolves.toBe('old report\n')
      await expect(readFile(`${reportPath}.tmp`, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})

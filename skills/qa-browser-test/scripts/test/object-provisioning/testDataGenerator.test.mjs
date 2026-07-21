import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  canAutoGenerate,
  buildTextFileContent,
  buildCsvContent,
  writeTestDataFile,
  generateStandaloneFiles,
  copyExistingFiles,
} from '../../lib/object-provisioning/testDataGenerator.mjs'

describe('testDataGenerator', () => {
  let tempDir

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'qa-test-data-'))
  })

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true })
  })

  describe('canAutoGenerate', () => {
    it('returns true for .txt files', () => {
      expect(canAutoGenerate({ file_extension: '.txt' })).toBe(true)
    })

    it('returns true for .csv files', () => {
      expect(canAutoGenerate({ file_extension: '.csv' })).toBe(true)
    })

    it('returns false for .xlsx files', () => {
      expect(canAutoGenerate({ file_extension: '.xlsx' })).toBe(false)
    })

    it('returns false for .pdf files', () => {
      expect(canAutoGenerate({ file_extension: '.pdf' })).toBe(false)
    })

    it('returns false for undefined extension', () => {
      expect(canAutoGenerate({})).toBe(false)
    })
  })

  describe('buildTextFileContent', () => {
    it('creates newline-separated values', () => {
      const content = buildTextFileContent({ valueCount: 5, description: 'test' })
      const lines = content.trim().split('\n')
      expect(lines).toHaveLength(5)
    })

    it('defaults to 10 values when count not specified', () => {
      const content = buildTextFileContent({})
      const lines = content.trim().split('\n')
      expect(lines).toHaveLength(10)
    })
  })

  describe('buildCsvContent', () => {
    it('creates CSV with header and rows', () => {
      const content = buildCsvContent({ rowCount: 3, columnCount: 2 })
      const lines = content.trim().split('\n')
      expect(lines).toHaveLength(4) // 1 header + 3 rows
      expect(lines[0]).toContain(',')
    })

    it('defaults to 10 rows and 1 column', () => {
      const content = buildCsvContent({})
      const lines = content.trim().split('\n')
      expect(lines).toHaveLength(11) // 1 header + 10 rows
    })
  })

  describe('writeTestDataFile', () => {
    it('writes file to output directory', async () => {
      await writeTestDataFile(tempDir, 'test.txt', 'hello\nworld')
      const content = readFileSync(join(tempDir, 'test.txt'), 'utf8')
      expect(content).toBe('hello\nworld')
    })

    it('creates directory if it does not exist', async () => {
      const nested = join(tempDir, 'sub', 'dir')
      await writeTestDataFile(nested, 'test.txt', 'data')
      const content = readFileSync(join(nested, 'test.txt'), 'utf8')
      expect(content).toBe('data')
    })

    it('rejects path traversal attempts', async () => {
      await expect(
        writeTestDataFile(tempDir, '../escape.txt', 'bad')
      ).rejects.toThrow('path traversal')
    })

    it('rejects absolute paths as fileName', async () => {
      await expect(
        writeTestDataFile(tempDir, '/etc/passwd', 'bad')
      ).rejects.toThrow('path traversal')
    })
  })

  describe('copyExistingFiles', () => {
    let sourceDir

    beforeEach(() => {
      sourceDir = join(tempDir, 'source')
      mkdirSync(sourceDir, { recursive: true })
      writeFileSync(join(sourceDir, 'test_5values.txt'), 'a\nb\nc\nd\ne')
      writeFileSync(join(sourceDir, 'test_10values.csv'), 'col1\n1\n2\n3')
    })

    it('copies specified files from source to target', async () => {
      const targetDir = join(tempDir, 'target')
      const result = await copyExistingFiles(sourceDir, targetDir, ['test_5values.txt'])
      expect(result.copied).toEqual(['test_5values.txt'])
      expect(result.failed).toEqual([])
      const content = readFileSync(join(targetDir, 'test_5values.txt'), 'utf8')
      expect(content).toBe('a\nb\nc\nd\ne')
    })

    it('reports files that do not exist in source', async () => {
      const targetDir = join(tempDir, 'target')
      const result = await copyExistingFiles(sourceDir, targetDir, ['nonexistent.txt'])
      expect(result.copied).toEqual([])
      expect(result.failed).toEqual(['nonexistent.txt'])
    })

    it('copies multiple files', async () => {
      const targetDir = join(tempDir, 'target')
      const result = await copyExistingFiles(sourceDir, targetDir, [
        'test_5values.txt',
        'test_10values.csv',
      ])
      expect(result.copied).toHaveLength(2)
      expect(readdirSync(targetDir)).toHaveLength(2)
    })

    it('returns empty results for missing source directory', async () => {
      const targetDir = join(tempDir, 'target')
      const result = await copyExistingFiles('/nonexistent/dir', targetDir, ['file.txt'])
      expect(result.copied).toEqual([])
      expect(result.failed).toEqual(['file.txt'])
    })

    it('rejects path traversal in file names', async () => {
      const targetDir = join(tempDir, 'target')
      const result = await copyExistingFiles(sourceDir, targetDir, ['../escape.txt'])
      expect(result.copied).toEqual([])
      expect(result.failed).toEqual(['../escape.txt'])
    })

    it('handles empty file list', async () => {
      const targetDir = join(tempDir, 'target')
      const result = await copyExistingFiles(sourceDir, targetDir, [])
      expect(result.copied).toEqual([])
      expect(result.failed).toEqual([])
    })
  })

  describe('generateStandaloneFiles', () => {
    it('generates .txt files for auto-generable prerequisites', async () => {
      const prereqs = [
        { object_type: 'test_data_file', object_name: 'gen_5values.txt', file_extension: '.txt', ready: false },
      ]
      const result = await generateStandaloneFiles(prereqs, tempDir)
      expect(result.generated).toEqual(['gen_5values.txt'])
      expect(readFileSync(join(tempDir, 'gen_5values.txt'), 'utf8').trim().split('\n').length).toBeGreaterThan(0)
    })

    it('generates .csv files', async () => {
      const prereqs = [
        { object_type: 'test_data_file', object_name: 'gen_data.csv', file_extension: '.csv', ready: false },
      ]
      const result = await generateStandaloneFiles(prereqs, tempDir)
      expect(result.generated).toEqual(['gen_data.csv'])
    })

    it('skips non-auto-generable files', async () => {
      const prereqs = [
        { object_type: 'test_data_file', object_name: 'data.xlsx', file_extension: '.xlsx', ready: false },
      ]
      const result = await generateStandaloneFiles(prereqs, tempDir)
      expect(result.generated).toEqual([])
      expect(result.skipped).toEqual(['data.xlsx'])
    })

    it('skips already-ready files', async () => {
      const prereqs = [
        { object_type: 'test_data_file', object_name: 'done.txt', file_extension: '.txt', ready: true },
      ]
      const result = await generateStandaloneFiles(prereqs, tempDir)
      expect(result.generated).toEqual([])
      expect(result.skipped).toEqual(['done.txt'])
    })

    it('handles empty prerequisites', async () => {
      const result = await generateStandaloneFiles([], tempDir)
      expect(result.generated).toEqual([])
      expect(result.skipped).toEqual([])
    })
  })
})

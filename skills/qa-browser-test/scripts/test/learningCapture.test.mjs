import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  buildLessonEntry,
  buildFinalLessonsFile,
  truncateLessons,
  appendLesson,
  readLessonsForPropagation,
} from '../lib/learningCapture.mjs'

const SCENARIO_RESULT = {
  id: 'scenario-01',
  title: 'Admin configures schedule',
  priority: 'P1',
  status: 'pass',
  knowledgeRequired: 'Admin console access, banner configuration',
  lessons: [
    'Save button requires confirmation dialog click',
    'Time picker is read-only, must use popup calendar',
  ],
}

const ENV_INFO = {
  url: 'https://test.example.com/Library/',
  application: 'MicroStrategy Library',
  feature: 'System Status Schedule',
}

describe('learningCapture', () => {
  describe('buildLessonEntry', () => {
    it('formats a lesson entry matching BCIN-2681 format', () => {
      const entry = buildLessonEntry(SCENARIO_RESULT)
      expect(entry).toContain('### Test 1: Admin configures schedule (P1)')
      expect(entry).toContain('**Knowledge Required:**')
      expect(entry).toContain('Admin console access')
      expect(entry).toContain('**Lessons:**')
      expect(entry).toContain('Save button requires confirmation dialog click')
    })

    it('includes test number from scenario id', () => {
      const result = { ...SCENARIO_RESULT, id: 'scenario-05' }
      const entry = buildLessonEntry(result)
      expect(entry).toContain('### Test 5:')
    })

    it('handles empty lessons array', () => {
      const result = { ...SCENARIO_RESULT, lessons: [] }
      const entry = buildLessonEntry(result)
      expect(entry).toContain('### Test 1:')
      expect(entry).toContain('No lessons captured')
    })
  })

  describe('buildFinalLessonsFile', () => {
    it('produces complete markdown matching BCIN-2681 format', () => {
      const lessons = [buildLessonEntry(SCENARIO_RESULT)]
      const file = buildFinalLessonsFile(ENV_INFO, lessons, {
        generalObservations: ['Modal dialogs are common'],
        recommendations: ['Pre-map all modal flows'],
      })

      expect(file).toContain('# ')
      expect(file).toContain('## Environment Knowledge')
      expect(file).toContain('https://test.example.com/Library/')
      expect(file).toContain('## Lessons Learned')
      expect(file).toContain('## General Observations')
      expect(file).toContain('Modal dialogs are common')
      expect(file).toContain('## Recommendations')
      expect(file).toContain('Pre-map all modal flows')
    })

    it('handles empty lessons', () => {
      const file = buildFinalLessonsFile(ENV_INFO, [])
      expect(file).toContain('## Environment Knowledge')
      expect(file).toContain('## Lessons Learned')
    })
  })

  describe('truncateLessons', () => {
    it('returns text unchanged when under limit', () => {
      const short = 'Line 1\nLine 2\nLine 3'
      expect(truncateLessons(short, 200)).toBe(short)
    })

    it('truncates to keep env knowledge + recent lessons', () => {
      const envSection = '## Environment Knowledge\n- URL: test\n\n'
      const lessonLines = Array.from({ length: 250 }, (_, i) => `- Lesson ${i + 1}`).join('\n')
      const text = `${envSection}## Lessons Learned\n${lessonLines}`

      const result = truncateLessons(text, 200)
      const lines = result.split('\n')
      expect(lines.length).toBeLessThanOrEqual(200)
      expect(result).toContain('## Environment Knowledge')
      // Should keep the most recent lessons
      expect(result).toContain('Lesson 250')
    })

    it('returns empty string for empty input', () => {
      expect(truncateLessons('', 200)).toBe('')
    })
  })

  describe('appendLesson (I/O)', () => {
    it('creates file and appends lesson entry', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'learn-test-'))
      try {
        const filePath = join(dir, 'lessons_learned.md')
        await appendLesson(filePath, '### Test 1: First\n- Lesson A\n')
        await appendLesson(filePath, '### Test 2: Second\n- Lesson B\n')
        const content = readFileSync(filePath, 'utf8')
        expect(content).toContain('### Test 1: First')
        expect(content).toContain('### Test 2: Second')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })

  describe('readLessonsForPropagation (I/O)', () => {
    it('reads full content when under limit', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'learn-test-'))
      try {
        const filePath = join(dir, 'lessons.md')
        const { writeFile } = await import('node:fs/promises')
        await writeFile(filePath, 'Short content\n', 'utf8')
        const result = await readLessonsForPropagation(filePath, 200)
        expect(result).toBe('Short content\n')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('returns empty string for non-existent file', async () => {
      const result = await readLessonsForPropagation('/tmp/no-such-file-learn-test.md', 200)
      expect(result).toBe('')
    })
  })
})

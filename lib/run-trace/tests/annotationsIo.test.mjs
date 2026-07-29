// The annotation store's I/O edge.
//
// Two properties carry the weight. The store lives OUTSIDE every run directory,
// so being used cannot change the evidence the rest of the tool measures; and
// the path is derived from validated coordinates, because this is the only
// write path in a tool that is otherwise read-only.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, readdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildAnnotation, foldAnnotations } from '../annotations.mjs'
import {
  appendAnnotation,
  readAnnotations,
  annotationFileFor,
  annotationsRootFor,
  newAnnotationId,
} from '../annotationsIo.mjs'

let root
const SKILL = 'qa-plan-orchestrator'
const FEATURE = 'BCIN-8194'
const RUN = '20260728T034041Z-020d2b9d'

const annotation = (over = {}) => buildAnnotation({
  id: 'a1',
  createdAt: '2026-07-29T09:00:00.000Z',
  author: 'xuyin@Strategy.com',
  target: { skill: SKILL, feature: FEATURE, run_id: RUN, kind: 'phase', ref: 'phase7' },
  severity: 'error',
  body: 'the SyntaxError here is a resume racing its own dispatch',
  ...over,
})

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'annotations-io-'))
  mkdirSync(join(root, 'output', SKILL, FEATURE, 'runs', RUN), { recursive: true })
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('annotationFileFor', () => {
  it('files one run’s annotations under output/.annotations, beside the skills', () => {
    expect(annotationFileFor(root, SKILL, FEATURE, RUN))
      .toBe(join(root, 'output', '.annotations', SKILL, FEATURE, `${RUN}.jsonl`))
  })

  // A caller that receives a path can write. Silently repairing `../../etc`
  // into something writable is how a traversal becomes a successful write.
  it('answers null for an unsafe coordinate rather than a sanitized path', () => {
    for (const bad of ['..', '../..', 'a/b', '.', '']) {
      expect(annotationFileFor(root, bad, FEATURE, RUN), bad).toBeNull()
      expect(annotationFileFor(root, SKILL, bad, RUN), bad).toBeNull()
      expect(annotationFileFor(root, SKILL, FEATURE, bad), bad).toBeNull()
    }
  })

  it('keeps every resolved path inside the annotations root', () => {
    const resolved = annotationFileFor(root, SKILL, FEATURE, RUN)
    expect(resolved.startsWith(annotationsRootFor(root))).toBe(true)
  })
})

describe('appendAnnotation', () => {
  it('writes the record and reads it back', () => {
    expect(appendAnnotation(root, annotation()).written).toBe(true)
    const { records } = readAnnotations(root, SKILL, FEATURE, RUN)
    expect(records).toHaveLength(1)
    expect(records[0].body).toMatch(/resume racing/)
  })

  it('appends rather than replacing, so an earlier version is never lost', () => {
    appendAnnotation(root, annotation({ body: 'first thought' }))
    appendAnnotation(root, annotation({ createdAt: '2026-07-29T10:00:00.000Z', body: 'second thought' }))

    const { records } = readAnnotations(root, SKILL, FEATURE, RUN)
    expect(records).toHaveLength(2)
    // Both are in the LOG; the fold resolves them to one.
    expect(foldAnnotations(records)).toHaveLength(1)
    expect(foldAnnotations(records)[0].body).toBe('second thought')
  })

  // THE POINT OF PUTTING THE STORE OUTSIDE THE RUN DIRECTORY. The completeness
  // gate reads that directory, the report's staleness is measured from its
  // mtimes, and the artifact panel now walks it and counts what it finds. A
  // viewer that wrote into it would change all three by being used.
  it('writes nothing into the run directory it annotates', () => {
    const runDir = join(root, 'output', SKILL, FEATURE, 'runs', RUN)
    const before = readdirSync(runDir)
    appendAnnotation(root, annotation())
    expect(readdirSync(runDir)).toEqual(before)
  })

  it('refuses an invalid record before the write, not after', () => {
    const result = appendAnnotation(root, annotation({ body: '' }))
    expect(result.written).toBe(false)
    expect(result.errors[0]).toMatch(/body/)
    expect(readAnnotations(root, SKILL, FEATURE, RUN).records).toEqual([])
  })

  it('refuses an unsafe coordinate and writes nothing', () => {
    const result = appendAnnotation(root, annotation({
      target: { skill: '../../etc', feature: FEATURE, run_id: RUN, kind: 'run', ref: null },
    }))
    expect(result.written).toBe(false)
    expect(result.errors.join(' ')).toMatch(/safe run coordinate/)
  })

  it('creates the directory tree on first write', () => {
    expect(appendAnnotation(root, annotation({
      target: { skill: 'qa-browser-test', feature: 'NEW-1', run_id: 'r1', kind: 'run', ref: null },
    })).written).toBe(true)
    expect(readAnnotations(root, 'qa-browser-test', 'NEW-1', 'r1').records).toHaveLength(1)
  })

  // A crash mid-append leaves a line with no terminating newline; the next
  // O_APPEND write would glue a good record onto it, losing two where the crash
  // cost one.
  it('repairs a partial trailing line instead of gluing the next record onto it', () => {
    const path = annotationFileFor(root, SKILL, FEATURE, RUN)
    mkdirSync(join(root, 'output', '.annotations', SKILL, FEATURE), { recursive: true })
    writeFileSync(path, '{"partial": tru', 'utf8')

    appendAnnotation(root, annotation())
    const { records, unparsable_lines: unparsable } = readAnnotations(root, SKILL, FEATURE, RUN)
    expect(records).toHaveLength(1)
    expect(unparsable).toBe(1)
    expect(readFileSync(path, 'utf8').split('\n').filter(Boolean)).toHaveLength(2)
  })
})

describe('readAnnotations', () => {
  it('answers an empty list for a run with no annotations, and no error', () => {
    expect(readAnnotations(root, SKILL, FEATURE, RUN)).toMatchObject({ records: [], unparsable_lines: 0, error: null })
  })

  // A reader that quietly drops what it cannot parse reports fewer annotations
  // than were written and gives no hint that it did.
  it('counts unparsable lines rather than silently skipping them', () => {
    appendAnnotation(root, annotation())
    const path = annotationFileFor(root, SKILL, FEATURE, RUN)
    writeFileSync(path, `${readFileSync(path, 'utf8')}not json\n{"also": not}\n`, 'utf8')

    const { records, unparsable_lines: unparsable } = readAnnotations(root, SKILL, FEATURE, RUN)
    expect(records).toHaveLength(1)
    expect(unparsable).toBe(2)
  })

  it('answers an error, not a crash, for an unsafe coordinate', () => {
    expect(readAnnotations(root, '..', FEATURE, RUN).error).toMatch(/unsafe/)
  })
})

describe('newAnnotationId', () => {
  it('is unique per call — ids come from the edge, never from the pure model', () => {
    expect(newAnnotationId()).not.toBe(newAnnotationId())
  })
})

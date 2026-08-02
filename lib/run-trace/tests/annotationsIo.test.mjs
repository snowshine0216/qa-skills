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
  listAnnotationSets,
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
  it('adds the physical JSONL path and line to every parsed record', () => {
    appendAnnotation(root, annotation({ body: 'first' }))
    appendAnnotation(root, annotation({ id: 'a2', body: 'second' }))

    const { records, path } = readAnnotations(root, SKILL, FEATURE, RUN)
    expect(records.map((record) => ({ path: record.storage_path, line: record.storage_line }))).toEqual([
      { path, line: 1 },
      { path, line: 2 },
    ])
  })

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

// The store is one file per run, so "every annotation" needed a walk that did
// not exist: the dashboard could only ever ask about one run at a time, which
// is why the one human-written thing in the tool was invisible from the board.
describe('listAnnotationSets', () => {
  const write = (skill, feature, runId, records) => {
    for (const record of records) appendAnnotation(root, { ...record, target: { ...record.target, skill, feature, run_id: runId } })
  }

  it('finds every run’s records under output/.annotations, across skills and features', () => {
    mkdirSync(join(root, 'output', 'qa-browser-test', 'BCED-4819', 'runs', 'run-b'), { recursive: true })
    write(SKILL, FEATURE, RUN, [annotation()])
    write('qa-browser-test', 'BCED-4819', 'run-b', [annotation({ id: 'b1', severity: 'blocker' })])

    const sets = listAnnotationSets(root)
    expect(sets).toHaveLength(2)
    expect(sets.map((set) => `${set.skill}|${set.feature}|${set.run_id}`).sort())
      .toEqual(['qa-browser-test|BCED-4819|run-b', `${SKILL}|${FEATURE}|${RUN}`])
    expect(sets.every((set) => set.records.length === 1)).toBe(true)
  })

  it('answers an empty list when nothing has ever been annotated', () => {
    expect(listAnnotationSets(root)).toEqual([])
  })

  it('answers an empty list rather than throwing when the store directory is absent', () => {
    const bare = mkdtempSync(join(tmpdir(), 'annotations-none-'))
    try {
      expect(listAnnotationSets(bare)).toEqual([])
    } finally {
      rmSync(bare, { recursive: true, force: true })
    }
  })

  // The walk is over a directory whose names became coordinates. A name that is
  // not a safe segment cannot address a run, and treating it as one would hand
  // the reader a path it should never resolve.
  it('skips a path segment that is not a safe run coordinate', () => {
    write(SKILL, FEATURE, RUN, [annotation()])
    mkdirSync(join(root, 'output', '.annotations', SKILL, FEATURE, 'nested'), { recursive: true })
    writeFileSync(join(root, 'output', '.annotations', SKILL, FEATURE, 'nested', 'deep.jsonl'), '{}\n')

    const sets = listAnnotationSets(root)
    expect(sets.map((set) => set.run_id)).toEqual([RUN])
  })

  it('ignores anything that is not a .jsonl file', () => {
    write(SKILL, FEATURE, RUN, [annotation()])
    writeFileSync(join(root, 'output', '.annotations', SKILL, FEATURE, 'README.md'), 'notes\n')

    expect(listAnnotationSets(root).map((set) => set.run_id)).toEqual([RUN])
  })

  // Carried through, not absorbed: a run whose file is damaged must reach the
  // digest as a damaged run, or the consolidated total is quietly short.
  it('carries each set’s unparsable-line count and read error through', () => {
    write(SKILL, FEATURE, RUN, [annotation()])
    const path = annotationFileFor(root, SKILL, FEATURE, RUN)
    writeFileSync(path, `${readFileSync(path, 'utf8')}{ this is not json\n`)

    const [set] = listAnnotationSets(root)
    expect(set.unparsable_lines).toBe(1)
    expect(set.error).toBeNull()
    expect(set.records).toHaveLength(1)
  })

  it('sorts the sets so two walks of one store agree', () => {
    mkdirSync(join(root, 'output', 'qa-browser-test', 'AAAA-1', 'runs', 'run-a'), { recursive: true })
    write('qa-browser-test', 'AAAA-1', 'run-a', [annotation({ id: 'x' })])
    write(SKILL, FEATURE, RUN, [annotation()])

    const keys = listAnnotationSets(root).map((set) => `${set.skill}|${set.feature}|${set.run_id}`)
    expect(keys).toEqual([...keys].sort())
  })
})

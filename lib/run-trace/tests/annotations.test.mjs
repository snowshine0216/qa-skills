// Operator annotations — the one thing on the dashboard a human writes.
//
// The tests that matter are about the append-only discipline. There is no edit
// and no delete: a correction is a new record with the same id, a retraction is
// a new record marking it retracted, and the LOG keeps every version while the
// FOLD shows current state. An operator's changed mind about what an error was
// is exactly what a later reader needs and exactly what an in-place edit
// destroys.
import { describe, it, expect } from 'vitest'
import {
  ANNOTATION_SCHEMA_VERSION,
  TARGET_KINDS,
  SEVERITIES,
  MAX_BODY_BYTES,
  validateAnnotation,
  foldAnnotations,
  annotationsByTarget,
  annotationTotals,
  targetKeyOf,
  buildAnnotation,
} from '../annotations.mjs'

const target = (over = {}) => ({
  skill: 'qa-plan-orchestrator',
  feature: 'BCIN-8194',
  run_id: '20260728T034041Z-020d2b9d',
  kind: 'phase',
  ref: 'phase7',
  ...over,
})

const annotation = (over = {}) => buildAnnotation({
  id: 'a1',
  createdAt: '2026-07-29T09:00:00.000Z',
  author: 'xuyin@Strategy.com',
  target: target(),
  severity: 'error',
  body: 'the SyntaxError here is a resume racing its own dispatch',
  ...over,
})

describe('the vocabularies are closed and frozen', () => {
  it('pins the target kinds an annotation may attach to', () => {
    expect([...TARGET_KINDS].sort()).toEqual(['artifact', 'attempt', 'error', 'llm_call', 'phase', 'run'])
    expect(Object.isFrozen(TARGET_KINDS)).toBe(true)
  })

  it('pins the severities, with note as the fallback', () => {
    expect([...SEVERITIES]).toEqual(['note', 'error', 'blocker'])
    expect(annotation({ severity: 'catastrophic' }).severity).toBe('note')
  })
})

describe('buildAnnotation', () => {
  it('builds a valid record from partial input', () => {
    expect(validateAnnotation(annotation())).toEqual([])
    expect(annotation().schema_version).toBe(ANNOTATION_SCHEMA_VERSION)
  })

  // The ref is how an annotation is FOUND; the label is what it was ABOUT. A
  // note written against a draft path still reads sensibly after the file is
  // renamed, because it says what the operator was looking at.
  it('carries the label the operator was looking at, beside the ref it attaches to', () => {
    const built = annotation({ target: target({ kind: 'artifact', ref: '/run/drafts/x.md', label: 'x.md' }) })
    expect(built.target).toMatchObject({ ref: '/run/drafts/x.md', label: 'x.md' })
  })

  it('defaults an unknown author rather than recording an empty one', () => {
    expect(annotation({ author: '  ' }).author).toBe('unknown')
  })

  it('normalizes a run-level target’s absent ref to null, never undefined', () => {
    expect(annotation({ target: target({ kind: 'run', ref: undefined }) }).target.ref).toBeNull()
  })
})

describe('validateAnnotation', () => {
  it('accepts a run-level annotation with no ref', () => {
    expect(validateAnnotation(annotation({ target: target({ kind: 'run', ref: null }) }))).toEqual([])
  })

  // A phase annotation with no phase is unplaceable — it would render nowhere,
  // or worse, against everything.
  it('requires a ref for every kind except run', () => {
    for (const kind of TARGET_KINDS.filter((entry) => entry !== 'run')) {
      expect(validateAnnotation(annotation({ target: target({ kind, ref: '' }) })), kind)
        .toContainEqual(expect.stringMatching(/ref/))
    }
  })

  it('rejects a target that does not name a run', () => {
    for (const key of ['skill', 'feature', 'run_id']) {
      expect(validateAnnotation(annotation({ target: target({ [key]: '' }) })))
        .toContainEqual(expect.stringMatching(key))
    }
  })

  it('rejects an empty body — a row that says a row exists is not an annotation', () => {
    expect(validateAnnotation(annotation({ body: '   ' }))).toContainEqual(expect.stringMatching(/body/))
  })

  it('rejects a body over the size limit, so the store stays notes and not pasted logs', () => {
    expect(validateAnnotation(annotation({ body: 'x'.repeat(MAX_BODY_BYTES + 1) })))
      .toContainEqual(expect.stringMatching(/limit/))
  })

  // A retraction has nothing left to say, so it is the one record allowed to
  // carry no body.
  it('allows a retraction to carry no body', () => {
    expect(validateAnnotation(annotation({ body: '', retracted: true }))).toEqual([])
  })

  it('never throws on garbage', () => {
    for (const garbage of [null, undefined, 'text', 42, []]) {
      expect(() => validateAnnotation(garbage)).not.toThrow()
      expect(validateAnnotation(garbage).length).toBeGreaterThan(0)
    }
  })
})

describe('foldAnnotations — the append-only log resolved to current state', () => {
  it('returns one entry per annotation id, oldest first by first creation', () => {
    const folded = foldAnnotations([
      annotation({ id: 'a1', createdAt: '2026-07-29T09:00:00.000Z' }),
      annotation({ id: 'a2', createdAt: '2026-07-29T08:00:00.000Z' }),
    ])
    expect(folded.map((row) => row.annotation_id)).toEqual(['a2', 'a1'])
  })

  it('lets a later record with the same id supersede an earlier one', () => {
    const folded = foldAnnotations([
      annotation({ body: 'first thought' }),
      annotation({ createdAt: '2026-07-29T10:00:00.000Z', body: 'actually it is a resume race' }),
    ])
    expect(folded).toHaveLength(1)
    expect(folded[0].body).toBe('actually it is a resume race')
  })

  // A corrected annotation must say it was corrected, rather than presenting
  // the newest wording as the only one there ever was.
  it('counts revisions and keeps the original creation time', () => {
    const folded = foldAnnotations([
      annotation({ body: 'first' }),
      annotation({ createdAt: '2026-07-29T10:00:00.000Z', body: 'second' }),
      annotation({ createdAt: '2026-07-29T11:00:00.000Z', body: 'third' }),
    ])
    expect(folded[0]).toMatchObject({ revisions: 3, first_created_at: '2026-07-29T09:00:00.000Z', body: 'third' })
  })

  it('drops a retracted annotation from current state', () => {
    const folded = foldAnnotations([
      annotation(),
      annotation({ createdAt: '2026-07-29T10:00:00.000Z', body: '', retracted: true }),
    ])
    expect(folded).toEqual([])
  })

  // A file being appended to while it is read ends in a half-written line. That
  // is the normal shape here, not the exotic one.
  it('drops records that do not validate rather than rendering them', () => {
    const folded = foldAnnotations([annotation(), { annotation_id: 'half' }, null, 'not an object'])
    expect(folded).toHaveLength(1)
  })

  it('never throws on garbage', () => {
    for (const garbage of [null, undefined, 'text', 42, {}]) {
      expect(() => foldAnnotations(garbage)).not.toThrow()
      expect(foldAnnotations(garbage)).toEqual([])
    }
  })
})

describe('annotationsByTarget', () => {
  const records = [
    annotation({ id: 'a1', target: target({ kind: 'phase', ref: 'phase7' }) }),
    annotation({ id: 'a2', target: target({ kind: 'phase', ref: 'phase7' }), body: 'and the halt above it' }),
    annotation({ id: 'a3', target: target({ kind: 'artifact', ref: '/run/qa_plan_final.md' }), body: 'this is the evidence' }),
  ]

  it('groups by target key so a row can render its own notes', () => {
    const grouped = annotationsByTarget(records)
    expect(grouped[targetKeyOf({ kind: 'phase', ref: 'phase7' })]).toHaveLength(2)
    expect(grouped[targetKeyOf({ kind: 'artifact', ref: '/run/qa_plan_final.md' })]).toHaveLength(1)
  })

  // The keys come from a file. `bucket['__proto__']` on an object literal writes
  // the prototype instead of a key, and the next read returns a non-array.
  it('uses a null-prototype map, so a ref named __proto__ is a key and not the prototype', () => {
    const grouped = annotationsByTarget([annotation({ target: target({ kind: 'phase', ref: '__proto__' }) })])
    expect(Object.getPrototypeOf(grouped)).toBeNull()
    expect(grouped['phase:__proto__']).toHaveLength(1)
  })
})

describe('annotationTotals', () => {
  it('counts by severity, which is what an operator filters on later', () => {
    expect(annotationTotals([
      annotation({ id: 'a1', severity: 'error' }),
      annotation({ id: 'a2', severity: 'blocker' }),
      annotation({ id: 'a3', severity: 'note' }),
      annotation({ id: 'a4', severity: 'note' }),
    ])).toEqual({ total: 4, note: 2, error: 1, blocker: 1 })
  })

  it('counts a retracted annotation nowhere', () => {
    expect(annotationTotals([
      annotation({ id: 'a1', severity: 'error' }),
      annotation({ id: 'a1', createdAt: '2026-07-29T10:00:00.000Z', body: '', retracted: true }),
    ])).toMatchObject({ total: 0, error: 0 })
  })
})

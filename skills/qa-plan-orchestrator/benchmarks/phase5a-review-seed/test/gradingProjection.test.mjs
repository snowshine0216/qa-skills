import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  buildPhase5aGradingProjection,
  PHASE5A_EVAL_META_PREFIX,
} from '../lib/gradingProjection.mjs'

describe('buildPhase5aGradingProjection', () => {
  it('strips well-formed eval-meta comments and preserves access-control prose', () => {
    const notes = [
      `<!-- ${PHASE5A_EVAL_META_PREFIX} arm=treatment run=abc -->`,
      '',
      '## Findings',
      '- verify access control for admin routes',
      '- treatment of null inputs must stay explicit',
    ].join('\n')

    const once = buildPhase5aGradingProjection({ notes, opaqueCaseId: 'case-7' })
    const twice = buildPhase5aGradingProjection({ notes, opaqueCaseId: 'case-7' })

    expect(once).toEqual(twice)
    expect(once.opaqueCaseId).toBe('case-7')
    expect(once.projectedNotes).toContain('access control')
    expect(once.projectedNotes).toContain('treatment of null')
    expect(once.projectedNotes).not.toContain(PHASE5A_EVAL_META_PREFIX)
  })

  it('rejects malformed residual meta markers', () => {
    expect(() => buildPhase5aGradingProjection({
      notes: `${PHASE5A_EVAL_META_PREFIX} arm=control\n## Notes\n`,
      opaqueCaseId: 'case-1',
    })).toThrow(/GRADING_META_MALFORMED/)
  })

  it('requires a caller-supplied opaque id (no randomness)', () => {
    expect(() => buildPhase5aGradingProjection({ notes: '# ok\n', opaqueCaseId: '' }))
      .toThrow(/GRADING_OPAQUE_ID_REQUIRED/)
    const a = buildPhase5aGradingProjection({ notes: '# ok\n', opaqueCaseId: 'resume-id' })
    const b = buildPhase5aGradingProjection({ notes: '# ok\n', opaqueCaseId: 'resume-id' })
    expect(createHash('sha256').update(a.projectedNotes).digest('hex'))
      .toBe(createHash('sha256').update(b.projectedNotes).digest('hex'))
  })
})

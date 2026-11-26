// Lines to blame from a fix PR's files (SPEC-feature-delivery § 15.3). Pure. Patches follow the real GitHub
// pulls/files shape read on 2026-11-26 (mojojs#10477, server#14314).
import { describe, expect, it } from 'vitest'
import { blameTargets, oldLinesOfPatch, skipReason } from '../../../lib/readers/delivery/blameLines.mjs'

// mojojs#10477, AMSelectorBox.js: one line replaced by a comment and a new line.
const MOJO = '@@ -329,7 +329,8 @@\n context a\n context b\n context c\n-old actions\n+// comment\n+new actions\n context d\n context e\n context f'
const file = (extra) => ({ filename: 'src/a.js', status: 'modified', patch: MOJO, ...extra })

describe('oldLinesOfPatch', () => {
  it('a replaced line → its old-side number', () => {
    expect(oldLinesOfPatch(MOJO)).toEqual([332])
  })

  // SZZ: only removed or replaced lines. The line above an insertion is not blamed: in the 2026-11-26 real check
  // it was the previous last entry of a list the fix appended to (an unrelated feature's server setting).
  it('a run that only adds → nothing to blame', () => {
    expect(oldLinesOfPatch('@@ -8,3 +8,5 @@\n a\n b\n c\n+x\n+y')).toEqual([])
  })

  it('removed lines in two hunks, and a no-newline marker is ignored', () => {
    const patch = '@@ -1,3 +1,2 @@\n a\n-b\n c\n@@ -20,2 +19,2 @@\n-old\n+new\n\\ No newline at end of file'
    expect(oldLinesOfPatch(patch)).toEqual([2, 20])
  })

  it('additions next to a replacement add nothing; the replaced lines count', () => {
    expect(oldLinesOfPatch('@@ -1,4 +1,5 @@\n a\n-b\n+b2\n+extra\n c\n+tail\n d')).toEqual([2])
  })

  it('no patch or a malformed one → no lines', () => {
    expect(oldLinesOfPatch(undefined)).toEqual([])
    expect(oldLinesOfPatch('garbage')).toEqual([])
  })
})

describe('skipReason', () => {
  it('added files, files without a patch, tests, lock files and docs are left out', () => {
    expect(skipReason(file({ status: 'added' }))).toBe('added')
    expect(skipReason(file({ patch: undefined }))).toBe('no-patch')
    expect(skipReason(file({ filename: 'tests/wdio/specs/a.spec.js' }))).toBe('test')
    expect(skipReason(file({ filename: 'src/__tests__/x.js' }))).toBe('test')
    expect(skipReason(file({ filename: 'src/x.test.ts' }))).toBe('test')
    expect(skipReason(file({ filename: 'package-lock.json' }))).toBe('lock')
    expect(skipReason(file({ filename: 'yarn.lock' }))).toBe('lock')
    expect(skipReason(file({ filename: 'README.md' }))).toBe('docs')
    expect(skipReason(file())).toBeNull()
  })
})

describe('blameTargets', () => {
  it('kept files with their lines; a renamed file is blamed under its old path; counts of what was left out', () => {
    const files = [
      file(),
      file({ filename: 'src/new.js', previous_filename: 'src/old.js', status: 'renamed' }),
      file({ filename: 'src/a.test.js' }),
      file({ filename: 'src/b.js', status: 'added' }),
      file({ filename: 'src/c.js', status: 'renamed', previous_filename: 'src/c0.js', patch: undefined }),
    ]
    expect(blameTargets(files)).toEqual({
      targets: [{ path: 'src/a.js', lines: [332] }, { path: 'src/old.js', lines: [332] }],
      skipped: { added: 1, 'no-patch': 1, test: 1 },
    })
  })

  it('a file whose patch only adds is counted as only-adds', () => {
    expect(blameTargets([file({ patch: '@@ -3,2 +3,3 @@\n a\n+new\n b' })])).toEqual({ targets: [], skipped: { 'only-adds': 1 } })
  })

  it('test folders spec/ and e2e/, more lock files and .MD docs are left out too', () => {
    expect(skipReason(file({ filename: 'web/spec/a.js' }))).toBe('test')
    expect(skipReason(file({ filename: 'web/e2e/a.js' }))).toBe('test')
    expect(skipReason(file({ filename: 'pnpm-lock.yaml' }))).toBe('lock')
    expect(skipReason(file({ filename: 'npm-shrinkwrap.json' }))).toBe('lock')
    expect(skipReason(file({ filename: 'NOTES.MD' }))).toBe('docs')
  })

  it('a huge patch stops collecting at the line cap', () => {
    const huge = '@@ -1,50000 +1,0 @@\n' + Array.from({ length: 50000 }, () => '-x').join('\n')
    const started = Date.now()
    expect(oldLinesOfPatch(huge, 100)).toHaveLength(100)
    expect(Date.now() - started).toBeLessThan(500)
  })

  it('at most 20 files and 100 lines a file', () => {
    const many = Array.from({ length: 22 }, (_, i) => file({ filename: `src/f${String(i).padStart(2, '0')}.js` }))
    const out = blameTargets(many)
    expect(out.targets).toHaveLength(20)
    expect(out.skipped).toEqual({ 'over-cap': 2 })
    const long = '@@ -1,150 +1,0 @@\n' + Array.from({ length: 150 }, () => '-x').join('\n')
    expect(blameTargets([file({ patch: long })]).targets[0].lines).toHaveLength(100)
  })
})

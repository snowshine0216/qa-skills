// F1g: `hand` preflights that the run's hand/ folder (screenshots, step logs, REPRO.md) is inside
// playwright-cli's allowed roots: the cwd its session starts in (and <cwd>/.playwright-cli). Live
// 2026-11-20: a data root under /private/tmp, outside the cwd, made every screenshot fail.
import { describe, expect, it } from 'vitest'
import { HAND_ROOT_ERROR, handRootRefusal, isInside } from '../../lib/hand/handRoot.mjs'

const PRIMARY = '/Users/u/Documents/Repository/qa-skills'
const RUN = `${PRIMARY}/output/automation-review/afternoon/2026-11-20`

describe('isInside (lexical, as playwright-cli checks a file)', () => {
  it('accepts the root itself and paths below it', () => {
    expect(isInside('/a/b', '/a/b')).toBe(true)
    expect(isInside('/a/b', '/a/b/c/d.png')).toBe(true)
    expect(isInside('/', '/x')).toBe(true)
  })

  it('refuses a sibling sharing the prefix and a parent', () => {
    expect(isInside('/a/b', '/a/bc/d.png')).toBe(false)
    expect(isInside('/a/b', '/a')).toBe(false)
    expect(isInside('/a/b', '/private/tmp/x')).toBe(false)
  })
})

describe('handRootRefusal', () => {
  it('passes a production run from the primary checkout (data root = cwd)', () => {
    expect(handRootRefusal({ runDir: RUN, cwd: PRIMARY })).toBeNull()
  })

  it('passes a data root below the cwd (a gitignored copy inside the checkout)', () => {
    expect(handRootRefusal({ runDir: `${PRIMARY}/output/areview-live/output/automation-review/afternoon/2026-11-20`, cwd: PRIMARY })).toBeNull()
  })

  it('refuses a /private/tmp data root with exit 1, the code, the hand folder and the allowed roots', () => {
    const out = handRootRefusal({ runDir: '/private/tmp/dr/output/automation-review/afternoon/2026-11-20', cwd: PRIMARY })
    expect(out).toMatchObject({
      exitCode: 1, error: HAND_ROOT_ERROR,
      handDir: '/private/tmp/dr/output/automation-review/afternoon/2026-11-20/hand',
      allowedRoots: [PRIMARY, `${PRIMARY}/.playwright-cli`],
    })
    expect(HAND_ROOT_ERROR).toBe('HAND_ROOT_OUTSIDE_CWD')
    expect(out.message).toContain('playwright-cli')
    expect(out.message).toContain(PRIMARY)
  })

  it('refuses the primary data root when the cwd is a managed clone under it (the clone is the playwright root)', () => {
    expect(handRootRefusal({ runDir: RUN, cwd: `${PRIMARY}/.claude/worktrees/w1` })).toMatchObject({ error: HAND_ROOT_ERROR })
  })

  it('compares the resolved paths (a relative run folder is taken from the cwd)', () => {
    expect(handRootRefusal({ runDir: 'output/automation-review/afternoon/2026-11-20', cwd: PRIMARY })).toBeNull()
    expect(handRootRefusal({ runDir: `${PRIMARY}/../elsewhere/run`, cwd: PRIMARY })).toMatchObject({ error: HAND_ROOT_ERROR })
  })
})

import { mkdtempSync, mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { assertMainOwnedPath } from '../lib/dashboardRoots.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('dashboard main-output boundary', () => {
  it('accepts a path inside main output', () => {
    expect(assertMainOwnedPath('/repo/main', '/repo/main/output/knowledge-corpus/run-1'))
      .toBe('/repo/main/output/knowledge-corpus/run-1')
  })

  it.each(['/repo/worktree/output/run-1', '/repo/main/knowledge', '/repo/main/output/../knowledge'])
    ('rejects production state outside main output: %s', candidate => {
      expect(() => assertMainOwnedPath('/repo/main', candidate)).toThrow(/main worktree output/i)
    })

  it('rejects a lexical child that escapes main output through a symlink', () => {
    const mainRoot = mkdtempSync(join(tmpdir(), 'dashboard-main-'))
    const outside = mkdtempSync(join(tmpdir(), 'dashboard-outside-'))
    roots.push(mainRoot, outside)
    mkdirSync(join(mainRoot, 'output'))
    symlinkSync(outside, join(mainRoot, 'output', 'escape'))
    expect(() => assertMainOwnedPath(mainRoot, join(mainRoot, 'output', 'escape', 'state.json')))
      .toThrow(/symlink/i)
  })
})

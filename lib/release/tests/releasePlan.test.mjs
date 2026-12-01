import { describe, it, expect } from 'vitest'
import { unreleasedSection, bumpKind, nextVersion, cutChangelog, planRelease } from '../releasePlan.mjs'
import { parseArgs } from '../cutRelease.mjs'

const CL = (unreleased) => `## Unreleased\n${unreleased}\n## v2.0.0 — 2026-12-01\n\n### Added\n- old\n`

describe('unreleasedSection', () => {
  it('returns the lines between ## Unreleased and the next ## heading', () => {
    expect(unreleasedSection(CL('\n### Fixed\n- a\n'))).toBe('### Fixed\n- a')
  })
  it('is empty when Unreleased has no content', () => {
    expect(unreleasedSection(CL('\n'))).toBe('')
  })
  it('is null when there is no ## Unreleased heading', () => {
    expect(unreleasedSection('## v1.0.0 — x\n- a\n')).toBeNull()
  })
})

describe('bumpKind', () => {
  it('Breaking → major', () => expect(bumpKind('### Breaking\n- x\n### Fixed\n- y')).toBe('major'))
  it('Added → minor', () => expect(bumpKind('### Added\n- x\n### Fixed\n- y')).toBe('minor'))
  it('Changed → minor', () => expect(bumpKind('### Changed\n- x')).toBe('minor'))
  it('Removed → minor', () => expect(bumpKind('### Removed\n- x')).toBe('minor'))
  it('only Fixed → patch', () => expect(bumpKind('### Fixed\n- x')).toBe('patch'))
  it('a heading with no bullet does not count', () => expect(bumpKind('### Breaking\n\n### Fixed\n- y')).toBe('patch'))
  it('nothing → none', () => expect(bumpKind('')).toBe('none'))
  it('bullets with no recognised heading → patch', () => expect(bumpKind('- loose note')).toBe('patch'))
})

describe('nextVersion', () => {
  it.each([
    ['2.0.0', 'major', '3.0.0'],
    ['2.0.0', 'minor', '2.1.0'],
    ['2.1.3', 'patch', '2.1.4'],
    ['2.1.3', 'minor', '2.2.0'],
    ['1.21', 'patch', '1.21.1'],
  ])('%s + %s → %s', (v, k, out) => expect(nextVersion(v, k)).toBe(out))
  it('rejects a non-numeric version', () => expect(() => nextVersion('x.y', 'patch')).toThrow(/VERSION/))
})

describe('cutChangelog', () => {
  it('renames Unreleased to the release heading and opens a fresh empty Unreleased', () => {
    const out = cutChangelog(CL('\n### Fixed\n- a\n'), '2.0.1', '2026-12-02')
    expect(out).toBe('## Unreleased\n\n## v2.0.1 — 2026-12-02\n\n### Fixed\n- a\n\n## v2.0.0 — 2026-12-01\n\n### Added\n- old\n')
  })
  it('does not mutate its input', () => {
    const input = CL('\n### Fixed\n- a\n')
    cutChangelog(input, '2.0.1', '2026-12-02')
    expect(input).toBe(CL('\n### Fixed\n- a\n'))
  })
})

describe('planRelease', () => {
  it('plans a minor release from Added', () => {
    expect(planRelease({ version: '2.0.0\n', changelog: CL('\n### Added\n- a\n'), date: '2026-12-02' })).toMatchObject({
      kind: 'release', bump: 'minor', from: '2.0.0', to: '2.1.0', tag: 'v2.1.0',
    })
  })
  it('skips when Unreleased is empty', () => {
    expect(planRelease({ version: '2.0.0', changelog: CL('\n'), date: 'd' })).toEqual({ kind: 'skip', reason: 'CHANGELOG "## Unreleased" is empty' })
  })
  it('refuses when there is no Unreleased section', () => {
    expect(planRelease({ version: '2.0.0', changelog: '## v2.0.0 — x\n', date: 'd' }).kind).toBe('error')
  })
  it('refuses when the tag already exists', () => {
    expect(planRelease({ version: '2.0.0', changelog: CL('\n### Fixed\n- a\n'), date: 'd', existingTags: ['v2.0.1'] }))
      .toEqual({ kind: 'error', reason: 'tag v2.0.1 already exists' })
  })
})

describe('parseArgs', () => {
  it('the last --root wins (a caller-supplied --root overrides the wrapper default)', () => {
    expect(parseArgs(['--root', '/default', '--root', '/caller']).root).toBe('/caller')
  })
  it('reads --pr and --dry-run', () => {
    expect(parseArgs(['--pr', '7', '--dry-run'])).toMatchObject({ pr: '7', dryRun: true })
  })
})

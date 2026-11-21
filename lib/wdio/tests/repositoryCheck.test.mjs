import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkRepositorySpecs } from '../repositoryCheck.mjs'

const CHECKER = 'tests/wdio/scripts/spec-architecture/check.mjs'
const SPEC = 'tests/wdio/specs/feature/example.spec.js'
const SOURCE = 'describe("example", () => {})\n'
const SHA = createHash('sha256').update(SOURCE).digest('hex')

function write(root, path, text) {
  const destination = join(root, path)
  mkdirSync(dirname(destination), { recursive: true })
  writeFileSync(destination, text)
}

function protocol(overrides = {}) {
  return {
    schemaVersion: 'wdio-spec-architecture/v1',
    ok: true,
    issues: [],
    files: [{ path: SPEC, sha256: SHA }],
    sourceMode: 'worktree',
    ...overrides,
  }
}

function installChecker(root, result, { status = 0, expectedArgs } = {}) {
  const source = [
    `const expected = ${JSON.stringify(expectedArgs ?? null)}`,
    'const actual = process.argv.slice(2)',
    'if (expected && JSON.stringify(actual) !== JSON.stringify(expected)) {',
    '  process.stdout.write("not-json")',
    '  process.exit(1)',
    '}',
    `process.stdout.write(${JSON.stringify(JSON.stringify(result))})`,
    `process.exit(${status})`,
  ].join('\n')
  write(root, CHECKER, source)
}

function check(root, overrides = {}) {
  return checkRepositorySpecs({
    worktreePath: root,
    specPaths: [SPEC],
    sourceMode: 'worktree',
    ...overrides,
  })
}

describe('checkRepositorySpecs', () => {
  let root

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'repository-check-'))
    write(root, SPEC, SOURCE)
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('rejects missing repository checker and incomplete successful results', () => {
    const missing = check(root)
    expect(missing.ok).toBe(false)
    expect(missing.errors.join('\n')).toMatch(/checker.*missing/i)

    installChecker(root, protocol({ files: [] }))
    const incomplete = check(root)
    expect(incomplete.ok).toBe(false)
    expect(incomplete.errors.join('\n')).toContain(SPEC)
  })

  it('requires requested mode and source coverage', () => {
    installChecker(root, protocol({ sourceMode: 'index' }))
    const wrongMode = check(root)
    expect(wrongMode.ok).toBe(false)
    expect(wrongMode.errors.join('\n')).toMatch(/sourceMode.*worktree/)

    installChecker(root, protocol(), {
      expectedArgs: ['--worktree', '--spec', SPEC],
    })
    expect(check(root)).toEqual(protocol())
  })

  it.each([
    {
      sourceMode: 'index',
      expectedArgs: ['--staged'],
      revisions: {},
    },
    {
      sourceMode: 'revision',
      expectedArgs: ['--base', 'base-sha', '--head', 'head-sha', '--spec', SPEC],
      revisions: { base: 'base-sha', head: 'head-sha' },
    },
  ])('uses repository CLI arguments for $sourceMode mode', ({ sourceMode, expectedArgs, revisions }) => {
    const result = protocol({ sourceMode })
    installChecker(root, result, { expectedArgs })
    expect(check(root, { sourceMode, ...revisions })).toEqual(result)
  })

  it('requires explicit requested coverage for index and revision checks', () => {
    installChecker(root, protocol({ sourceMode: 'index' }))
    const result = check(root, { specPaths: [], sourceMode: 'index' })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/requested.*path/i)
  })

  it('returns repository checker diagnostics unchanged', () => {
    const issue = {
      ruleId: 'no-selector-calls-in-spec',
      path: SPEC,
      line: 3,
      column: 5,
      message: 'Use a page-object method',
    }
    const laterIssue = {
      ...issue,
      ruleId: 'no-dom-query-in-spec',
      line: 10,
      column: 1,
      message: 'Move DOM access to the page object',
    }
    const checkerResult = protocol({
      ok: false,
      issues: [issue, laterIssue],
      sourceMode: 'index',
    })
    installChecker(root, checkerResult, { status: 3 })
    const result = check(root, { sourceMode: 'index' })
    expect(result).toEqual(checkerResult)
    expect(result.issues[0]).toEqual(issue)
  })

  it('rejects malformed output, nonzero success, and incorrect worktree digests', () => {
    write(root, CHECKER, 'process.stdout.write("not-json")\n')
    const malformed = check(root)
    expect(malformed.ok).toBe(false)
    expect(malformed.errors.join('\n')).toMatch(/JSON/)

    installChecker(root, protocol(), { status: 2 })
    const nonzero = check(root)
    expect(nonzero.ok).toBe(false)
    expect(nonzero.errors.join('\n')).toMatch(/exit.*2/i)

    installChecker(
      root,
      protocol({
        files: [{ path: SPEC, sha256: '0'.repeat(64) }],
      }),
    )
    const wrongDigest = check(root)
    expect(wrongDigest.ok).toBe(false)
    expect(wrongDigest.errors.join('\n')).toMatch(/digest/i)
  })

  // Checkpoint F H2: approved-draft runs the repository's checker with a scrubbed environment; absent → inherited.
  it('passes options.env to the checker process; inherits when absent', () => {
    installChecker(root, protocol())
    const seen = []
    const spawnSyncFn = (_bin, _argv, options) => {
      seen.push(options.env)
      return { status: 0, stdout: JSON.stringify(protocol()), stderr: '' }
    }
    check(root, { spawnSyncFn, env: { PATH: '/usr/bin', GIT_DIR: '/g' } })
    check(root, { spawnSyncFn })
    expect(seen).toEqual([{ PATH: '/usr/bin', GIT_DIR: '/g' }, undefined])
  })

  it('returns failures for null or scalar protocol rows without throwing', () => {
    const malformedRows = [protocol({ issues: [null] }), protocol({ files: ['not-a-file-row'] })]
    for (const checkerResult of malformedRows) {
      installChecker(root, checkerResult)
      expect(() => check(root)).not.toThrow()
      const result = check(root)
      expect(result.ok).toBe(false)
      expect(result.errors.join('\n')).toMatch(/invalid fields/)
    }
  })
})

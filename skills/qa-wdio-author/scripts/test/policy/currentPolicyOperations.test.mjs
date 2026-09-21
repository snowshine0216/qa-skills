import { describe, expect, it, vi } from 'vitest'
import { verifyCurrentPolicy } from '../../lib/policy/currentPolicy.mjs'

const SPEC = 'tests/wdio/specs/example.spec.js'
const HELPER = 'tests/wdio/specs/helpers/rawSelectors.js'
const contract = {
  base: 'm2021',
  spec_paths: [SPEC],
  declared_changes: [{ path: HELPER, action: 'modify' }],
}

function input(overrides = {}) {
  return {
    worktreePath: '/tmp/wt',
    runDir: '/tmp/run',
    contract,
    task: {},
    changedPaths: [],
    fileExistsFn: () => true,
    changedOperationsFn: vi.fn(() => ({ ok: true, errors: [], changes: [] })),
    checkHookFn: () => ({ ok: true, status: 'installed', errors: [] }),
    checkSpecsFn: () => ({
      schemaVersion: 'wdio-spec-architecture/v1',
      ok: true,
      issues: [],
      files: [{ path: SPEC, sha256: 'a'.repeat(64) }],
      sourceMode: 'worktree',
    }),
    verifyReuseFn: async () => ({ ok: true, errors: [], digest: 'sha256:reuse' }),
    ...overrides,
  }
}

const architectureFailure = (ruleId) => ({
  ok: false,
  errors: [],
  issues: [{ ruleId, path: SPEC, line: 1, column: 1, message: `${ruleId} failure` }],
  files: [],
  sourceMode: 'worktree',
})

describe('verifyCurrentPolicy operation boundaries', () => {
  it('rejects an actual operation that differs from approval', async () => {
    const result = await verifyCurrentPolicy(input({
      changedPaths: [HELPER],
      changedOperationsFn: () => ({
        ok: true,
        errors: [],
        changes: [{ path: HELPER, action: 'delete' }],
      }),
    }))
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      `changed path ${HELPER} operation delete does not match approved modify`,
    )
  })

  it('allows only repairable policy diagnostics through the pre-edit gate', async () => {
    const rawSelector = await verifyCurrentPolicy(input({
      checkSpecsFn: () => architectureFailure('raw-selector'),
    }))
    expect(rawSelector.ok).toBe(false)
    expect(rawSelector.preEditOk).toBe(true)
    expect(rawSelector.preEditErrors).toEqual([])
    expect(rawSelector.errors.join('\n')).toContain('raw-selector')

    const parseFailure = await verifyCurrentPolicy(input({
      checkSpecsFn: () => architectureFailure('parse-error'),
    }))
    expect(parseFailure.preEditOk).toBe(false)
    expect(parseFailure.preEditErrors.join('\n')).toContain('parse-error')
  })

  it('checks committed operations and source bytes in revision mode', async () => {
    const options = input({
      sourceMode: 'revision',
      baseRef: 'origin/m2021',
      headRef: 'HEAD',
      changedOperationsFn: vi.fn(() => ({
        ok: true,
        errors: [],
        changes: [{ path: HELPER, action: 'modify' }],
      })),
    })
    options.checkSpecsFn = vi.fn(() => ({
      ok: true,
      issues: [],
      files: [HELPER, SPEC].sort().map((path) => ({ path, sha256: 'a'.repeat(64) })),
      sourceMode: 'revision',
    }))
    expect((await verifyCurrentPolicy(options)).ok).toBe(true)
    expect(options.changedOperationsFn).toHaveBeenCalledWith({
      worktreePath: '/tmp/wt', baseRef: 'origin/m2021', headRef: 'HEAD',
    })
    expect(options.checkSpecsFn).toHaveBeenCalledWith({
      worktreePath: '/tmp/wt', specPaths: [HELPER, SPEC].sort(), sourceMode: 'revision',
      base: 'origin/m2021', head: 'HEAD',
    })
  })
})

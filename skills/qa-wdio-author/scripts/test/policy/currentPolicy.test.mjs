import { describe, expect, it, vi } from 'vitest'
import { verifyCurrentPolicy } from '../../lib/policy/currentPolicy.mjs'

const SPEC = 'tests/wdio/specs/example.spec.js'
const HELPER = 'tests/wdio/specs/helpers/rawSelectors.js'
const contract = {
  version: 'wdio-author-contract/v2',
  spec_paths: [SPEC],
  declared_changes: [],
}

function passing(overrides = {}) {
  return {
    worktreePath: '/tmp/wt',
    runDir: '/tmp/run',
    contract,
    task: {},
    changedPaths: [],
    changedOperationsFn: vi.fn(() => ({ ok: true, errors: [], changes: [] })),
    fileExistsFn: () => true,
    checkHookFn: vi.fn(() => ({ ok: true, status: 'installed', errors: [] })),
    checkSpecsFn: vi.fn(() => ({
      schemaVersion: 'wdio-spec-architecture/v1',
      ok: true,
      issues: [],
      files: [{ path: SPEC, sha256: 'a'.repeat(64) }],
      sourceMode: 'worktree',
    })),
    verifyReuseFn: vi.fn(async () => ({
      ok: true,
      errors: [],
      digest: 'sha256:reuse',
    })),
    ...overrides,
  }
}

describe('verifyCurrentPolicy', () => {
  it('runs hook status, fresh repository checking, and approved reuse paths', async () => {
    const input = passing()
    const result = await verifyCurrentPolicy(input)
    expect(result.ok).toBe(true)
    expect(input.checkHookFn).toHaveBeenCalledWith({ worktreePath: '/tmp/wt' })
    expect(input.checkSpecsFn).toHaveBeenCalledWith({
      worktreePath: '/tmp/wt',
      specPaths: [SPEC],
      sourceMode: 'worktree',
    })
    expect(input.verifyReuseFn).toHaveBeenCalledWith(
      expect.objectContaining({
        changedPaths: [],
        worktreePath: '/tmp/wt',
      }),
    )
  })

  it('checks an approved changed helper even when the selected spec does not import it', async () => {
    const input = passing({
      contract: {
        ...contract,
        declared_changes: [{ path: HELPER, action: 'modify' }],
      },
      changedPaths: [HELPER],
      changedOperationsFn: vi.fn(() => ({
        ok: true,
        errors: [],
        changes: [{ path: HELPER, action: 'modify' }],
      })),
    })
    input.checkSpecsFn = vi.fn(() => ({
      schemaVersion: 'wdio-spec-architecture/v1',
      ok: true,
      issues: [],
      files: [SPEC, HELPER].sort().map((path) => ({ path, sha256: 'a'.repeat(64) })),
      sourceMode: 'worktree',
    }))
    const result = await verifyCurrentPolicy(input)
    expect(result.ok).toBe(true)
    expect(input.checkSpecsFn).toHaveBeenCalledWith({
      worktreePath: '/tmp/wt',
      specPaths: [SPEC, HELPER].sort(),
      sourceMode: 'worktree',
    })
  })

  it('allows a missing fresh spec only for first author dispatch', async () => {
    const input = passing({
      allowMissingSpecs: true,
      fileExistsFn: () => false,
    })
    const result = await verifyCurrentPolicy(input)
    expect(result.ok).toBe(true)
    expect(result.architecture.skipped).toBe(true)
    expect(input.checkSpecsFn).not.toHaveBeenCalled()
    expect(input.checkHookFn).toHaveBeenCalledOnce()
    expect(input.verifyReuseFn).toHaveBeenCalledOnce()
  })

  it('combines hook, architecture, and reuse diagnostics without a checksOk override', async () => {
    const input = passing({
      checkHookFn: () => ({
        ok: false,
        status: 'missing',
        errors: ['hook missing'],
      }),
      checkSpecsFn: () => ({
        ok: false,
        issues: [
          {
            ruleId: 'wdio-no-raw-selector',
            path: SPEC,
            line: 2,
            column: 3,
            message: 'raw selector',
          },
        ],
        files: [],
        sourceMode: 'worktree',
      }),
      verifyReuseFn: async () => ({
        ok: false,
        errors: ['reuse approval changed'],
      }),
    })
    const result = await verifyCurrentPolicy(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toEqual([
      'hook missing',
      `${SPEC}:2:3 wdio-no-raw-selector raw selector`,
      'reuse approval changed',
    ])
  })

  it('fails false empty reports from every mandatory gate', async () => {
    const result = await verifyCurrentPolicy(
      passing({
        checkHookFn: () => ({ ok: false, status: 'missing', errors: [] }),
        checkSpecsFn: () => ({
          ok: false,
          issues: [],
          files: [],
          sourceMode: 'worktree',
        }),
        verifyReuseFn: async () => ({ ok: false, errors: [] }),
      }),
    )
    expect(result.ok).toBe(false)
    expect(result.errors).toEqual([
      'repository hook status missing',
      'repository architecture check failed',
      'approved reuse validation failed',
    ])
  })

})

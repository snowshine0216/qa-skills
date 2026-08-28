import { describe, it, expect } from 'vitest'
import {
  validateContractEnvelope,
  validateContract,
} from '../../lib/contract/validate.mjs'
import { cloneJson, loadContractFixture } from './loadFixture.mjs'

describe('validateContractEnvelope', () => {
  it('accepts a minimal envelope with the pinned version', () => {
    expect(validateContractEnvelope({ version: 'wdio-author-contract/v1' }))
      .toEqual({ version: 'wdio-author-contract/v1' })
  })

  it('rejects a missing version', () => {
    expect(() => validateContractEnvelope({})).toThrow(/version/)
  })

  it('rejects unknown extra top-level keys', () => {
    expect(() => validateContractEnvelope({
      version: 'wdio-author-contract/v1',
      extra: true,
    })).toThrow(/unknown/)
  })
})

describe('validateContract success', () => {
  it('accepts the tc-shape fixture without mutating input', () => {
    const input = loadContractFixture('tc-shape')
    const result = validateContract(input, { feature: 'BCIN-9122' })
    expect(result.ok).toBe(true)
    expect(result.value.selected_cases[0].id).toBe('TC81200_1')
    expect(result.value.binding_requirements).toEqual([])
    expect(Object.isFrozen(result.value)).toBe(true)
    input.mode = 'create'
    expect(result.value.mode).toBe('refactor')
  })

  it('accepts the path-shape fixture for the same suite', () => {
    const result = validateContract(loadContractFixture('path-shape'), { feature: 'BCIN-9122' })
    expect(result.ok).toBe(true)
    expect(result.value.spec_paths[0]).toBe(
      'tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js',
    )
    expect(result.value.binding_requirements).toEqual([])
  })

  it('accepts the prose-shape fixture with declared binding keys', () => {
    const result = validateContract(loadContractFixture('prose-shape'), { feature: 'FEAT-SYN' })
    expect(result.ok).toBe(true)
    expect(result.value.mode).toBe('create')
    expect(result.value.suite_slug).toBe('folder-filter')
    expect(result.value.binding_requirements).toEqual([
      { key: 'targetFolder', kind: 'object_id_name' },
      { key: 'folderPath', kind: 'string_array' },
    ])
    expect(result.value.declared_changes.map((row) => row.path)).toContain(
      'tests/wdio/specs/regression/filters/objects.js',
    )
  })
})

describe('validateContract failures', () => {
  it('does not throw on an invalid contract', () => {
    expect(() => validateContract(null)).not.toThrow()
    expect(validateContract(null)).toEqual({ ok: false, errors: ['contract must be an object'] })
  })

  it('rejects extra top-level keys', () => {
    expect(validateContract(loadContractFixture('extra-key'))).toEqual({
      ok: false,
      errors: ['unknown contract keys: notes'],
    })
  })

  it('rejects a missing primary role', () => {
    const input = cloneJson(loadContractFixture('tc-shape'))
    input.user_roles = [{ role: 'reviewer', username: 'bob' }]
    expect(validateContract(input)).toEqual({
      ok: false,
      errors: ['user_roles must include a primary role'],
    })
  })

  it('rejects empty selected_cases', () => {
    const input = cloneJson(loadContractFixture('tc-shape'))
    input.selected_cases = []
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('selected_cases must be a non-empty array')
  })

  it('rejects a selected spec_path that is not in spec_paths', () => {
    const input = cloneJson(loadContractFixture('tc-shape'))
    input.selected_cases = [{
      id: 'TC81200_1',
      spec_path: 'tests/wdio/specs/regression/other/Other.spec.js',
      purpose: 'keep report SQL View coverage',
      objects: ['SQL View report'],
    }]
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('selected_cases[0].spec_path is not listed in spec_paths')
  })

  it('rejects selected_cases missing purpose or objects', () => {
    const input = cloneJson(loadContractFixture('tc-shape'))
    const { purpose: _purpose, objects: _objects, ...rest } = input.selected_cases[0]
    input.selected_cases = [rest]
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'selected_cases[0] must have exact keys id, spec_path, purpose, objects',
    )
  })

  it('rejects an empty purpose', () => {
    const input = cloneJson(loadContractFixture('tc-shape'))
    input.selected_cases = [{ ...input.selected_cases[0], purpose: '   ' }]
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('selected_cases[0].purpose must be a non-empty string')
  })

  it('rejects GUID object names', () => {
    const input = cloneJson(loadContractFixture('tc-shape'))
    input.selected_cases = [{
      ...input.selected_cases[0],
      objects: ['0123456789ABCDEF0123456789ABCDEF'],
    }]
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('selected_cases[0].objects[0] must not be a GUID')
  })

  it('accepts purpose with named objects and with an empty objects array', () => {
    const named = cloneJson(loadContractFixture('tc-shape'))
    named.selected_cases = [{
      ...named.selected_cases[0],
      purpose: 'keep report SQL View coverage',
      objects: ['SQL View report'],
    }]
    const namedResult = validateContract(named, { feature: 'BCIN-9122' })
    expect(namedResult.ok).toBe(true)
    expect(namedResult.value.selected_cases[0].purpose).toBe('keep report SQL View coverage')
    expect(namedResult.value.selected_cases[0].objects).toEqual(['SQL View report'])

    const empty = cloneJson(named)
    empty.selected_cases = [{ ...empty.selected_cases[0], objects: [] }]
    const emptyResult = validateContract(empty, { feature: 'BCIN-9122' })
    expect(emptyResult.ok).toBe(true)
    expect(emptyResult.value.selected_cases[0].objects).toEqual([])
  })

  it('rejects a path outside tests/wdio that is not a declared change', () => {
    const result = validateContract(loadContractFixture('invalid-path'))
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('spec_paths[1] must stay under tests/wdio/')
  })

  it('rejects a declared_changes path under .git', () => {
    const input = cloneJson(loadContractFixture('tc-shape'))
    input.declared_changes = [{ path: '.git/hooks/pre-commit', action: 'create' }]
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('declared_changes[0].path must stay under tests/wdio/')
  })

  it('rejects non-empty binding_requirements without a declared binding .js path', () => {
    const input = cloneJson(loadContractFixture('prose-shape'))
    input.declared_changes = input.declared_changes.filter((row) => (
      !String(row.path).endsWith('.js') || input.spec_paths.includes(row.path)
    ))
    const result = validateContract(input, { feature: 'FEAT-SYN' })
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => (
      error.includes('binding_requirements') && error.includes('declared_changes')
    ))).toBe(true)
  })

  it('rejects the wrong head when feature is provided', () => {
    const input = cloneJson(loadContractFixture('tc-shape'))
    input.head = 'codex/wrong'
    input.ci = { ...input.ci, head: 'codex/wrong' }
    const result = validateContract(input, { feature: 'BCIN-9122' })
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('head must equal codex/bcin-9122-report-sql-view')
  })

  it('rejects credential-looking extra keys except user_roles username', () => {
    const withPassword = cloneJson(loadContractFixture('tc-shape'))
    withPassword.password = 'secret'
    expect(validateContract(withPassword).errors).toContain('password is forbidden')

    const withToken = cloneJson(loadContractFixture('tc-shape'))
    withToken.ci = { ...withToken.ci, token: 'abc' }
    expect(validateContract(withToken).errors).toContain('ci.token is forbidden')

    const withUsername = cloneJson(loadContractFixture('tc-shape'))
    withUsername.selected_cases = [
      { ...withUsername.selected_cases[0], username: 'x' },
    ]
    expect(validateContract(withUsername).errors).toContain(
      'selected_cases[0].username is forbidden',
    )
  })
})

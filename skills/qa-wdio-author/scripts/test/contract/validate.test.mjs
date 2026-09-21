import { describe, it, expect } from 'vitest'
import {
  validateContractEnvelope,
  validateContract,
} from '../../lib/contract/validate.mjs'
import { declaredBindingJsPaths } from '../../lib/contract/validateBindings.mjs'
import { cloneJson, loadContractFixture } from './loadFixture.mjs'

const BINDING_JS = 'tests/wdio/specs/regression/filters/objects.js'
const FILTER_PANEL_JS = 'tests/wdio/pageObjects/report/ReportFilterPanel.js'
const SAVE_AS_EDITOR_JS = 'tests/wdio/pageObjects/report/SaveAsEditor.js'

describe('validateContractEnvelope', () => {
  it('accepts a minimal envelope with the pinned version', () => {
    expect(validateContractEnvelope({ version: 'wdio-author-contract/v1' }))
      .toEqual({ version: 'wdio-author-contract/v1' })
  })

  it('accepts v1, v2, and v3 envelopes', () => {
    expect(validateContractEnvelope({ version: 'wdio-author-contract/v1' }))
      .toEqual({ version: 'wdio-author-contract/v1' })
    expect(validateContractEnvelope({ version: 'wdio-author-contract/v2' }))
      .toEqual({ version: 'wdio-author-contract/v2' })
    expect(validateContractEnvelope({ version: 'wdio-author-contract/v3' }))
      .toEqual({ version: 'wdio-author-contract/v3' })
  })

  it('rejects a missing version', () => {
    expect(() => validateContractEnvelope({})).toThrow(/version/)
  })

  it('rejects an unknown version', () => {
    expect(() => validateContractEnvelope({ version: 'wdio-author-contract/v0' }))
      .toThrow(/version/)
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
      BINDING_JS,
    )
  })

  it('accepts binding data alongside declared page-object changes', () => {
    const input = cloneJson(loadContractFixture('prose-shape'))
    input.declared_changes.push(
      { path: FILTER_PANEL_JS, action: 'modify' },
      { path: SAVE_AS_EDITOR_JS, action: 'modify' },
      { path: BINDING_JS, action: 'modify' },
    )

    const result = validateContract(input, { feature: 'FEAT-SYN' })

    expect(result.ok).toBe(true)
    expect(declaredBindingJsPaths({
      declaredChanges: input.declared_changes,
      specPaths: input.spec_paths,
    })).toEqual([BINDING_JS])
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

  it('rejects deleted and outside-spec binding destinations', () => {
    const deleted = cloneJson(loadContractFixture('prose-shape'))
    deleted.declared_changes = deleted.declared_changes.map((row) => (
      row.path === BINDING_JS ? { ...row, action: 'delete' } : row
    ))
    expect(validateContract(deleted, { feature: 'FEAT-SYN' }).ok).toBe(false)

    const outsideSpecs = cloneJson(loadContractFixture('prose-shape'))
    outsideSpecs.declared_changes = outsideSpecs.declared_changes.map((row) => (
      row.path === BINDING_JS ? { ...row, path: FILTER_PANEL_JS } : row
    ))
    expect(validateContract(outsideSpecs, { feature: 'FEAT-SYN' }).ok).toBe(false)
  })

  it('rejects ambiguous binding destinations and ignores unregistered specs', () => {
    const input = cloneJson(loadContractFixture('prose-shape'))
    input.declared_changes.push(
      { path: 'tests/wdio/specs/regression/filters/other.js', action: 'create' },
      { path: 'tests/wdio/specs/regression/filters/Unregistered.spec.js', action: 'create' },
    )

    const paths = declaredBindingJsPaths({
      declaredChanges: input.declared_changes,
      specPaths: input.spec_paths,
    })

    expect(paths).toEqual([
      BINDING_JS,
      'tests/wdio/specs/regression/filters/other.js',
    ])
    expect(validateContract(input, { feature: 'FEAT-SYN' }).ok).toBe(false)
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

  it('rejects a v1 selected case that adds procedure as an extra key', () => {
    const input = cloneJson(loadContractFixture('tc-shape'))
    input.selected_cases = [{
      ...input.selected_cases[0],
      procedure: { preconditions: [], steps: [], cleanup: [], oracle_refs: [] },
    }]
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'selected_cases[0] must have exact keys id, spec_path, purpose, objects',
    )
  })
})

describe('validateContract v2', () => {
  it('accepts the six-case BCIN-9016 fixture', () => {
    const input = loadContractFixture('v2-six-case')
    const result = validateContract(input, { feature: 'BCIN-9016' })
    expect(result.ok).toBe(true)
    expect(result.value.selected_cases).toHaveLength(6)
    expect(result.value.selected_cases.map((item) => item.id)).toEqual([
      'BCIN-9016_01',
      'BCIN-9016_02',
      'BCIN-9016_03',
      'BCIN-9016_04',
      'BCIN-9016_05',
      'BCIN-9016_06',
    ])
    expect(result.value.coverage_map.some((row) => row.disposition === 'lower_level')).toBe(true)
    expect(result.value.selected_cases[4].objects).toEqual([
      'SubsetReportFromTimeProductRegionCube',
    ])
    expect(result.value.selected_cases[5].modes).toEqual(['authoring', 'consumption'])
  })

  it('accepts the v2-actionable fixture without mutating input', () => {
    const input = loadContractFixture('v2-actionable')
    const result = validateContract(input, { feature: 'BCIN-9122' })
    expect(result.ok).toBe(true)
    expect(result.value.version).toBe('wdio-author-contract/v2')
    expect(result.value.selected_cases[0].procedure.steps).toEqual([{
      action: 'Alter a report filter in authoring mode and execute the report',
      expected: 'The grid changes and Last Updated remains a valid timestamp',
    }])
    expect(result.value.requirements).toEqual([{
      id: 'operator-request-04',
      source_kind: 'operator_request',
      title: 'Authoring filter alteration and consumption round trip',
      priority: 'P2',
      targets: [
        { surface: 'Library-Report', mode: 'authoring' },
        { surface: 'Library-Report', mode: 'consumption' },
      ],
      steps: [{
        action: 'Alter a report filter in authoring mode and execute the report',
        expected: 'The grid changes and Last Updated remains a valid timestamp',
      }],
    }])
    expect(result.value.coverage_map).toEqual([{
      requirement_id: 'operator-request-04',
      disposition: 'selected_case',
      case_ids: ['TC81200_1'],
      evidence_refs: [],
      rationale: '',
    }])
    expect(Object.isFrozen(result.value)).toBe(true)
    input.mode = 'create'
    expect(result.value.mode).toBe('refactor')
  })

  it('rejects extra v2 selected-case keys', () => {
    const input = cloneJson(loadContractFixture('v2-actionable'))
    input.selected_cases = [{ ...input.selected_cases[0], notes: 'extra' }]
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'selected_cases[0] must have exact keys id, spec_path, purpose, objects, modes, source_requirement_ids, procedure',
    )
  })

  it('rejects a purpose-only v2 case', () => {
    const result = validateContract(loadContractFixture('v2-purpose-only'))
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'selected_cases[0] must have exact keys id, spec_path, purpose, objects, modes, source_requirement_ids, procedure',
    )
  })

  it('rejects a zero-step v2 procedure', () => {
    const result = validateContract(loadContractFixture('v2-zero-step'))
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'selected_cases[0].procedure.steps must be a non-empty array',
    )
  })

  it('rejects a v2 step that has action without expected', () => {
    const result = validateContract(loadContractFixture('v2-action-without-expected'))
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'selected_cases[0].procedure.steps[0] must have exact keys action, expected',
    )
  })

  it('rejects an unknown contract version', () => {
    const input = cloneJson(loadContractFixture('tc-shape'))
    input.version = 'wdio-author-contract/v0'
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toEqual([
      'version must be wdio-author-contract/v1 or wdio-author-contract/v2 or wdio-author-contract/v3',
    ])
  })
})

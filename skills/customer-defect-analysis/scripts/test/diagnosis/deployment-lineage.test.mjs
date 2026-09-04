import { describe, expect, it } from 'vitest'
import {
  extractStatusVersions,
  renderDeploymentLineage,
  validateDeploymentLineage,
} from '../../lib/diagnosis/deployment-lineage.mjs'

function locatedRecord(overrides = {}) {
  return {
    status: 'located',
    libraryVersion: '11.6.0700.00397J',
    iServerVersion: '11.6.0700.00500',
    librarySource: 'api-status',
    iServerSource: 'api-status',
    evidence: ['analysis/library-status.json'],
    ...overrides,
  }
}

function unresolvedRecord(overrides = {}) {
  return {
    status: 'unresolved',
    nextLookup: 'What is the iServer version for this Library deployment?',
    evidence: ['analysis/library-status.json'],
    ...overrides,
  }
}

describe('extractStatusVersions', () => {
  it('reads webVersion and iServerVersion from a status payload', () => {
    expect(extractStatusVersions({
      webVersion: '11.6.0700.00397J',
      iServerVersion: '11.6.0700.00500',
    })).toEqual({
      libraryVersion: '11.6.0700.00397J',
      iServerVersion: '11.6.0700.00500',
    })
  })

  it('accepts libraryVersion and iserverVersion case variants', () => {
    expect(extractStatusVersions({
      LIBRARYVERSION: '11.6.0800.00523',
      iserverVersion: '11.6.0800.00185',
    })).toEqual({
      libraryVersion: '11.6.0800.00523',
      iServerVersion: '11.6.0800.00185',
    })
  })

  it('returns empty strings when version keys are missing and does not throw', () => {
    expect(extractStatusVersions({})).toEqual({ libraryVersion: '', iServerVersion: '' })
    expect(extractStatusVersions(null)).toEqual({ libraryVersion: '', iServerVersion: '' })
    expect(extractStatusVersions(undefined)).toEqual({ libraryVersion: '', iServerVersion: '' })
  })
})

describe('validateDeploymentLineage', () => {
  it('accepts a located record with both version tokens, sources, and run-root evidence', () => {
    expect(validateDeploymentLineage(locatedRecord())).toEqual({ valid: true, errors: [] })
  })

  it('accepts an unresolved record with a next-lookup question when versions are missing', () => {
    expect(validateDeploymentLineage(unresolvedRecord())).toEqual({ valid: true, errors: [] })
    expect(validateDeploymentLineage(unresolvedRecord({
      libraryVersion: '',
      iServerVersion: '',
    }))).toEqual({ valid: true, errors: [] })
  })

  it.each([
    null,
    undefined,
    'located',
    ['located'],
  ])('rejects a non-object record %s', (record) => {
    expect(validateDeploymentLineage(record)).toEqual({
      valid: false,
      errors: ['deployment-lineage record must be an object'],
    })
  })

  it('rejects a missing status', () => {
    const { status: _status, ...record } = locatedRecord()
    expect(validateDeploymentLineage(record).errors).toEqual(['status is required'])
  })

  it('rejects a status other than located or unresolved', () => {
    expect(validateDeploymentLineage(locatedRecord({ status: 'guessed' })).errors)
      .toEqual(['status must be located or unresolved'])
  })

  it('rejects located versions that are too short or lack a digit', () => {
    expect(validateDeploymentLineage(locatedRecord({
      libraryVersion: 'none',
      iServerVersion: 'build',
    })).errors).toEqual(expect.arrayContaining([
      'libraryVersion must be a substantive version token',
      'iServerVersion must be a substantive version token',
    ]))
  })

  it('rejects located sources outside api-status and account-menu', () => {
    expect(validateDeploymentLineage(locatedRecord({
      librarySource: 'mstrConfig',
      iServerSource: 'guess',
    })).errors).toEqual(expect.arrayContaining([
      'librarySource must be api-status or account-menu',
      'iServerSource must be api-status or account-menu',
    ]))
  })

  it('rejects evidence that is not a nonempty run-root locator list', () => {
    expect(validateDeploymentLineage(locatedRecord({
      evidence: ['https://github.com/org/ssf/blob/main/status.json'],
    })).errors).toContain('evidence must be a nonempty array of evidence locators')
    expect(validateDeploymentLineage(unresolvedRecord({
      evidence: [],
    })).errors).toContain('evidence must be a nonempty array of evidence locators')
  })

  it('rejects an unresolved record without a question-shaped next lookup', () => {
    expect(validateDeploymentLineage(unresolvedRecord({
      nextLookup: 'Look at the Account menu.',
    })).errors).toContain('nextLookup must be a question of at least 24 characters')
  })
})

describe('renderDeploymentLineage', () => {
  it('renders a located record as the exact Deployment lineage projection', () => {
    expect(renderDeploymentLineage(locatedRecord())).toBe([
      '**Library version:** 11.6.0700.00397J',
      '**iServer version:** 11.6.0700.00500',
      '**Library source:** api-status',
      '**iServer source:** api-status',
      '**Evidence:** `analysis/library-status.json`',
    ].join('\n'))
  })

  it('renders an unresolved record as status, next lookup, and evidence', () => {
    expect(renderDeploymentLineage(unresolvedRecord())).toBe([
      '**Status:** unresolved',
      '**Next lookup:** What is the iServer version for this Library deployment?',
      '**Evidence:** `analysis/library-status.json`',
    ].join('\n'))
  })

  it('throws when asked to render an invalid record', () => {
    expect(() => renderDeploymentLineage(null)).toThrow(/Cannot render invalid deployment-lineage record/)
  })
})

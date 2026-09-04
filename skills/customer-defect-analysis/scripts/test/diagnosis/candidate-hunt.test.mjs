import { describe, expect, it } from 'vitest'
import { validateCandidateHunt } from '../../lib/diagnosis/candidate-hunt.mjs'

function ticketKeySearch(overrides = {}) {
  return {
    command: 'gh search prs "ISSUE-1"',
    outcome: 'hits',
    evidence: 'analysis/candidate-hunt/ticket-key-search.txt',
    ...overrides,
  }
}

function fileBlame(overrides = {}) {
  return {
    command: 'git log -S write_date -- ssf.js',
    outcome: 'hits',
    evidence: 'analysis/candidate-hunt/file-blame.txt',
    ...overrides,
  }
}

function completeRecord(overrides = {}) {
  return {
    status: 'complete',
    ticketKeySearch: ticketKeySearch(),
    ...overrides,
  }
}

function skippedRecord(overrides = {}) {
  return {
    status: 'skipped',
    huntSkippedBecause: 'no-regression-evidence',
    evidence: ['analysis/code-notes.md'],
    ...overrides,
  }
}

function failedSearch(overrides = {}) {
  return ticketKeySearch({
    outcome: 'failed',
    evidence: 'analysis/candidate-hunt/ticket-key-stderr.txt',
    ...overrides,
  })
}

describe('validateCandidateHunt', () => {
  it('accepts a complete hunt with ticket-key hits and no file blame', () => {
    expect(validateCandidateHunt(completeRecord(), {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    })).toEqual({ valid: true, errors: [] })
  })

  it('accepts a complete hunt with an empty ticket-key search plus file blame when the smoking gun is located', () => {
    expect(validateCandidateHunt(completeRecord({
      ticketKeySearch: ticketKeySearch({ outcome: 'empty' }),
      fileBlame: fileBlame(),
    }), {
      changeStatus: 'proven-regression',
      smokingGunStatus: 'located',
    })).toEqual({ valid: true, errors: [] })
  })

  it('accepts an empty ticket-key search without file blame when the smoking gun is not located', () => {
    expect(validateCandidateHunt(completeRecord({
      ticketKeySearch: ticketKeySearch({ outcome: 'empty' }),
    }), {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'unresolved',
    })).toEqual({ valid: true, errors: [] })
  })

  it('accepts skipped hunts for no-regression-evidence, unresolved, or missing changeStatus', () => {
    expect(validateCandidateHunt(skippedRecord(), {
      changeStatus: 'no-regression-evidence',
      smokingGunStatus: 'located',
    })).toEqual({ valid: true, errors: [] })
    expect(validateCandidateHunt(skippedRecord({ huntSkippedBecause: 'unresolved' }), {
      changeStatus: 'unresolved',
      smokingGunStatus: 'located',
    })).toEqual({ valid: true, errors: [] })
    expect(validateCandidateHunt(skippedRecord({ huntSkippedBecause: 'missing-change-status' }), {
      smokingGunStatus: 'located',
    })).toEqual({ valid: true, errors: [] })
  })

  it.each([
    null,
    undefined,
    'complete',
    ['complete'],
  ])('rejects a non-object record %s', (record) => {
    expect(validateCandidateHunt(record, {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    })).toEqual({
      valid: false,
      errors: ['candidate-hunt record must be an object'],
    })
  })

  it('rejects a missing status', () => {
    const { status: _status, ...record } = completeRecord()
    expect(validateCandidateHunt(record, {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    }).errors).toEqual(['status is required'])
  })

  it('rejects a status other than skipped, complete, or hunt-failed', () => {
    expect(validateCandidateHunt(completeRecord({ status: 'empty' }), {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    }).errors).toEqual(['status must be skipped, complete, or hunt-failed'])
  })

  it.each(['suspected-regression', 'proven-regression'])(
    'rejects skipped when changeStatus is %s',
    (changeStatus) => {
      expect(validateCandidateHunt(skippedRecord(), {
        changeStatus,
        smokingGunStatus: 'located',
      }).errors).toEqual([
        'skipped is invalid when changeStatus is proven-regression or suspected-regression',
      ])
    },
  )

  it('rejects skipped when huntSkippedBecause does not match changeStatus', () => {
    expect(validateCandidateHunt(skippedRecord({ huntSkippedBecause: 'unresolved' }), {
      changeStatus: 'no-regression-evidence',
      smokingGunStatus: 'located',
    }).errors).toContain('huntSkippedBecause must match changeStatus')
  })

  it('rejects skipped without evidence locators', () => {
    expect(validateCandidateHunt(skippedRecord({ evidence: [] }), {
      changeStatus: 'no-regression-evidence',
      smokingGunStatus: 'located',
    }).errors).toContain('evidence must be a nonempty array of evidence locators')
  })

  it('rejects a complete hunt with empty ticket-key search and no fileBlame when the smoking gun is located', () => {
    expect(validateCandidateHunt(completeRecord({
      ticketKeySearch: ticketKeySearch({ outcome: 'empty' }),
    }), {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    }).errors).toContain(
      'fileBlame is required when ticket-key search is empty and smoking gun is located',
    )
  })

  it('rejects an empty ticket-key search described as success', () => {
    expect(validateCandidateHunt(completeRecord({
      ticketKeySearch: ticketKeySearch({ outcome: 'success' }),
    }), {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'unresolved',
    }).errors).toEqual(expect.arrayContaining([
      'empty ticket-key search must not be described as success',
    ]))
  })

  it('rejects a GitHub URL as the only hunt without a command log', () => {
    expect(validateCandidateHunt({
      status: 'complete',
      url: 'https://github.com/org/repo/pull/12',
    }, {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    }).errors).toContain('GitHub URL is not a hunt command log')
    expect(validateCandidateHunt(completeRecord({
      ticketKeySearch: ticketKeySearch({
        command: 'https://github.com/org/repo/pull/12',
      }),
    }), {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    }).errors).toContain('GitHub URL is not a hunt command log')
  })

  it('rejects ticket-key search that does not mention gh search prs', () => {
    expect(validateCandidateHunt(completeRecord({
      ticketKeySearch: ticketKeySearch({ command: 'git log --all --grep ISSUE-1' }),
    }), {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    }).errors).toContain('ticketKeySearch command must mention gh search prs')
  })

  it('rejects fileBlame whose command does not contain git log -S or blame', () => {
    expect(validateCandidateHunt(completeRecord({
      ticketKeySearch: ticketKeySearch({ outcome: 'empty' }),
      fileBlame: fileBlame({ command: 'git log -- ssf.js' }),
    }), {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    }).errors).toContain('fileBlame command must contain git log -S or blame')
  })

  it('accepts fileBlame whose command uses git blame', () => {
    expect(validateCandidateHunt(completeRecord({
      ticketKeySearch: ticketKeySearch({ outcome: 'empty' }),
      fileBlame: fileBlame({ command: 'git blame -L 115,115 ssf.js' }),
    }), {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    })).toEqual({ valid: true, errors: [] })
  })

  it('does not treat hunt-failed as empty', () => {
    expect(validateCandidateHunt(completeRecord({
      ticketKeySearch: failedSearch(),
    }), {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    })).toEqual({
      valid: false,
      errors: expect.arrayContaining([
        'failed search must use status hunt-failed',
      ]),
    })
    expect(validateCandidateHunt({
      status: 'hunt-failed',
      ticketKeySearch: ticketKeySearch({ outcome: 'empty' }),
    }, {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    }).errors).toEqual(expect.arrayContaining([
      'hunt-failed must not be described as empty',
    ]))
    expect(validateCandidateHunt({
      status: 'hunt-failed',
      ticketKeySearch: failedSearch({ notes: 'empty search' }),
    }, {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    }).errors).toContain('hunt-failed must not be described as empty')
    expect(validateCandidateHunt({
      status: 'hunt-failed',
      ticketKeySearch: failedSearch(),
    }, {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    })).toEqual({ valid: true, errors: [] })
  })

  it('accepts hunt-failed when fileBlame failed after an empty ticket-key search', () => {
    expect(validateCandidateHunt({
      status: 'hunt-failed',
      ticketKeySearch: ticketKeySearch({ outcome: 'empty' }),
      fileBlame: fileBlame({
        outcome: 'failed',
        evidence: 'analysis/candidate-hunt/file-blame-stderr.txt',
      }),
    }, {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    })).toEqual({ valid: true, errors: [] })
  })

  it('rejects hunt records that set introducing', () => {
    expect(validateCandidateHunt(completeRecord({ role: 'introducing' }), {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    }).errors).toContain('hunt must not set introducing')
    expect(validateCandidateHunt(completeRecord({
      ticketKeySearch: ticketKeySearch({ outcome: 'empty' }),
      fileBlame: fileBlame({ role: 'introducing' }),
    }), {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    }).errors).toContain('hunt must not set introducing')
  })

  it('rejects causal vocabulary in hunt command fields', () => {
    expect(validateCandidateHunt(completeRecord({
      ticketKeySearch: ticketKeySearch({
        command: 'gh search prs "ISSUE-1" caused the wrap',
      }),
    }), {
      changeStatus: 'suspected-regression',
      smokingGunStatus: 'located',
    }).errors).toContain('ticketKeySearch command must not use causal vocabulary')
  })
})

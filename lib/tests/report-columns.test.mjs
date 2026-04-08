import { describe, it, expect } from 'vitest'
import {
  resolveFailureType,
  resolveVerdict,
  resolveAction,
  resolveJustification,
  resolveSpectreLink,
  buildFailureRow,
} from '../report-columns.mjs'

const SPECTRE_URL = 'http://spectre.internal/projects/proj/suites/10/runs/99#test_1'
const SCREENSHOT_ERROR_MSG = 'Screenshot "toolbar" doesn\'t match the baseline.'
const ASSERTION_ERROR_MSG = 'In default app, Download Dossier button shows up is expected to be true, instead we have false'

describe('resolveFailureType', () => {
  it('returns Script error when no spectreUrl', () => {
    expect(resolveFailureType({ errorMsg: ASSERTION_ERROR_MSG })).toBe('Script error')
  })

  it('returns Image comparison when spectreUrl + screenshot errorMsg', () => {
    expect(resolveFailureType({ spectreUrl: SPECTRE_URL, errorMsg: SCREENSHOT_ERROR_MSG })).toBe('Image comparison')
  })

  it('returns Script error when spectreUrl but errorMsg is an assertion (mixed error)', () => {
    expect(resolveFailureType({ spectreUrl: SPECTRE_URL, errorMsg: ASSERTION_ERROR_MSG })).toBe('Script error')
  })

  it('returns Image comparison when spectreUrl and no errorMsg', () => {
    expect(resolveFailureType({ spectreUrl: SPECTRE_URL, errorMsg: '' })).toBe('Image comparison')
  })

  it('returns Image comparison for bare screenshot format (no quoted name)', () => {
    const bareMsg = 'Screenshot doesn\'t match. Visit http://spectre/runs/1 for details.'
    expect(resolveFailureType({ spectreUrl: SPECTRE_URL, errorMsg: bareMsg })).toBe('Image comparison')
  })
})

describe('resolveVerdict', () => {
  it('returns True failure for script error (no spectreUrl)', () => {
    expect(resolveVerdict({ errorMsg: ASSERTION_ERROR_MSG })).toBe('True failure')
  })

  it('returns True failure for real_failure image comparison', () => {
    expect(resolveVerdict({
      spectreUrl: SPECTRE_URL,
      errorMsg: SCREENSHOT_ERROR_MSG,
      verdict: { verdict: 'real_failure' },
    })).toBe('True failure')
  })

  it('returns False alarm for false_alarm image comparison', () => {
    expect(resolveVerdict({
      spectreUrl: SPECTRE_URL,
      errorMsg: SCREENSHOT_ERROR_MSG,
      verdict: { verdict: 'false_alarm' },
    })).toBe('False alarm')
  })

  it('returns Intentional change for update_baseline image comparison', () => {
    expect(resolveVerdict({
      spectreUrl: SPECTRE_URL,
      errorMsg: SCREENSHOT_ERROR_MSG,
      verdict: { verdict: 'update_baseline' },
    })).toBe('Intentional change')
  })

  it('returns Unknown for image comparison with no verdict', () => {
    expect(resolveVerdict({ spectreUrl: SPECTRE_URL, errorMsg: SCREENSHOT_ERROR_MSG })).toBe('Unknown')
  })

  it('returns True failure for mixed error (spectreUrl + assertion errorMsg)', () => {
    expect(resolveVerdict({
      spectreUrl: SPECTRE_URL,
      errorMsg: ASSERTION_ERROR_MSG,
      verdict: { verdict: 'real_failure', reason: 'some image diff analysis' },
    })).toBe('True failure')
  })
})

describe('resolveAction', () => {
  it('returns fix script for script error (no spectreUrl)', () => {
    expect(resolveAction({ errorMsg: ASSERTION_ERROR_MSG })).toBe('fix script')
  })

  it('returns fix script for real_failure image comparison', () => {
    expect(resolveAction({
      spectreUrl: SPECTRE_URL,
      errorMsg: SCREENSHOT_ERROR_MSG,
      verdict: { verdict: 'real_failure' },
    })).toBe('fix script')
  })

  it('returns update image for false_alarm image comparison', () => {
    expect(resolveAction({
      spectreUrl: SPECTRE_URL,
      errorMsg: SCREENSHOT_ERROR_MSG,
      verdict: { verdict: 'false_alarm' },
    })).toBe('update image')
  })

  it('returns update baseline for update_baseline image comparison', () => {
    expect(resolveAction({
      spectreUrl: SPECTRE_URL,
      errorMsg: SCREENSHOT_ERROR_MSG,
      verdict: { verdict: 'update_baseline' },
    })).toBe('update baseline')
  })

  it('returns log issue for image comparison with no verdict', () => {
    expect(resolveAction({ spectreUrl: SPECTRE_URL, errorMsg: SCREENSHOT_ERROR_MSG })).toBe('log issue')
  })

  it('returns fix script for mixed error (spectreUrl + assertion errorMsg)', () => {
    expect(resolveAction({
      spectreUrl: SPECTRE_URL,
      errorMsg: ASSERTION_ERROR_MSG,
      verdict: { verdict: 'real_failure', reason: 'some image diff analysis' },
    })).toBe('fix script')
  })
})

describe('resolveJustification', () => {
  it('returns errorMsg for script error (no spectreUrl)', () => {
    expect(resolveJustification({ errorMsg: ASSERTION_ERROR_MSG })).toBe(ASSERTION_ERROR_MSG)
  })

  it('returns verdict.reason for image comparison', () => {
    expect(resolveJustification({
      spectreUrl: SPECTRE_URL,
      errorMsg: SCREENSHOT_ERROR_MSG,
      verdict: { verdict: 'real_failure', reason: 'icons differ in count' },
    })).toBe('icons differ in count')
  })

  it('returns errorMsg for mixed error (spectreUrl + assertion), ignoring vision verdict.reason', () => {
    expect(resolveJustification({
      spectreUrl: SPECTRE_URL,
      errorMsg: ASSERTION_ERROR_MSG,
      verdict: { verdict: 'real_failure', reason: 'Baseline shows 11 toolbar icons...' },
    })).toBe(ASSERTION_ERROR_MSG)
  })

  it('falls back to errorMsg when no verdict.reason', () => {
    expect(resolveJustification({ spectreUrl: SPECTRE_URL, errorMsg: SCREENSHOT_ERROR_MSG })).toBe(SCREENSHOT_ERROR_MSG)
  })

  it('returns empty string when nothing set', () => {
    expect(resolveJustification({})).toBe('')
  })
})

describe('resolveSpectreLink', () => {
  it('returns — for script error', () => {
    expect(resolveSpectreLink({ errorMsg: ASSERTION_ERROR_MSG })).toBe('—')
  })

  it('renders link for image comparison', () => {
    expect(resolveSpectreLink({ spectreUrl: SPECTRE_URL })).toBe('[view](http://spectre.internal/projects/proj/suites/10/runs/99#1)')
  })
})

describe('buildFailureRow', () => {
  it('builds correct row for mixed error — classifies as Script error', () => {
    const f = {
      tcId: 'TC76714',
      specFile: 'customapp/CustomAppShowToolBar.spec.js',
      errorMsg: ASSERTION_ERROR_MSG,
      spectreUrl: SPECTRE_URL,
      verdict: { verdict: 'real_failure', reason: 'Baseline shows 11 toolbar icons...' },
    }
    const row = buildFailureRow(f)
    expect(row).toContain('Script error')
    expect(row).toContain('True failure')
    expect(row).toContain('fix script')
    expect(row).toContain(ASSERTION_ERROR_MSG)
    expect(row).not.toContain('Image comparison')
    expect(row).not.toContain('Baseline shows 11 toolbar icons')
  })
})

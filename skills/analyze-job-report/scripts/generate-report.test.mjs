import { describe, it, expect } from 'vitest'
import { generateReport } from './generate-report.mjs'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const JOB_URL = 'http://jenkins:8080/job/JobName/924'
const DATE = '2026-03-31'

const scriptFailure = {
  tcId: 'TC97485_21',
  specFile: 'Report_undoredo_authoringClear.spec.js',
  errorMsg: 'Assertion failed: Year not removed after redo',
}

const imageFalseAlarm = {
  tcId: 'TC12345',
  specFile: 'ObjectsPanel_visual.spec.js',
  errorMsg: 'Screenshot "ObjectsPanel baseline" doesn\'t match the baseline. Visit http://spectre/projects/wdio_ci/runs/1034 for details.',
  spectreUrl: 'http://spectre/projects/wdio_ci/runs/1034',
  verdict: {
    verdict: 'false_alarm',
    reason: 'Minor pixel diff within threshold',
    image_description: 'Slight color difference',
    confidence: 'high',
  },
}

const imageRealFailure = {
  tcId: 'TC99999',
  specFile: 'SomePanel_visual.spec.js',
  errorMsg: 'Screenshot "SomePanel layout" doesn\'t match the baseline. Visit http://spectre/projects/wdio_ci/runs/2000 for details.',
  spectreUrl: 'http://spectre/projects/wdio_ci/runs/2000',
  verdict: {
    verdict: 'real_failure',
    reason: 'Button moved significantly',
    image_description: 'Layout shift',
    confidence: 'high',
  },
}

const imageUnknownVerdict = {
  tcId: 'TC11111',
  specFile: 'Toolbar_visual.spec.js',
  errorMsg: 'Screenshot "Toolbar state" doesn\'t match the baseline. Visit http://spectre/projects/wdio_ci/runs/3000 for details.',
  spectreUrl: 'http://spectre/projects/wdio_ci/runs/3000',
  verdict: {
    verdict: 'unknown',
    reason: 'Cannot determine if change is intentional',
    image_description: 'Some difference',
    confidence: 'low',
  },
}

const imageUpdateBaseline = {
  tcId: 'TC85654',
  specFile: 'Menubar_visual.spec.js',
  errorMsg: 'Screenshot "Menubar layout" doesn\'t match the baseline. Visit http://10.23.33.4:3000/projects/wdio_ci/runs/887#test_6382336 for details.',
  spectreUrl: 'http://10.23.33.4:3000/projects/wdio_ci/runs/887#test_6382336',
  verdict: {
    verdict: 'update_baseline',
    reason: 'New menubar design shipped in this release',
    image_description: 'Menubar layout redesigned',
    confidence: 'high',
  },
}

const imageNoVerdict = {
  tcId: 'TC22222',
  specFile: 'Canvas_visual.spec.js',
  errorMsg: 'Screenshot "Canvas render" doesn\'t match the baseline. Visit http://spectre/projects/wdio_ci/runs/4000 for details.',
  spectreUrl: 'http://spectre/projects/wdio_ci/runs/4000',
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('generateReport', () => {
  describe('zero failures', () => {
    it('returns a report with "No failures found" when failures array is empty', () => {
      const report = generateReport(JOB_URL, DATE, [])
      expect(report).toContain('No failures found')
    })

    it('does not contain a table header when there are no failures', () => {
      const report = generateReport(JOB_URL, DATE, [])
      expect(report).not.toContain('| TC ID |')
    })
  })

  describe('header metadata', () => {
    it('contains the job URL as a markdown link', () => {
      const report = generateReport(JOB_URL, DATE, [scriptFailure])
      expect(report).toContain(`[${JOB_URL}](${JOB_URL})`)
    })

    it('contains the date', () => {
      const report = generateReport(JOB_URL, DATE, [scriptFailure])
      expect(report).toContain(DATE)
    })

    it('contains the total failure count', () => {
      const report = generateReport(JOB_URL, DATE, [scriptFailure, imageFalseAlarm])
      expect(report).toContain('Total failures:** 2')
    })

    it('contains the script failure count', () => {
      const report = generateReport(JOB_URL, DATE, [scriptFailure, imageFalseAlarm])
      expect(report).toContain('1 script')
    })

    it('contains the image comparison failure count', () => {
      const report = generateReport(JOB_URL, DATE, [scriptFailure, imageFalseAlarm])
      expect(report).toContain('1 image comparison')
    })
  })

  describe('script failure row', () => {
    it('has Failure Type = "Script error"', () => {
      const report = generateReport(JOB_URL, DATE, [scriptFailure])
      expect(report).toContain('Script error')
    })

    it('has Verdict = "True failure"', () => {
      const report = generateReport(JOB_URL, DATE, [scriptFailure])
      const rows = tableRows(report)
      expect(rows[0]).toContain('True failure')
    })

    it('has Action = "fix script"', () => {
      const report = generateReport(JOB_URL, DATE, [scriptFailure])
      const rows = tableRows(report)
      expect(rows[0]).toContain('fix script')
    })

    it('has Spectre Link = "—"', () => {
      const report = generateReport(JOB_URL, DATE, [scriptFailure])
      const rows = tableRows(report)
      expect(rows[0]).toContain('—')
    })

    it('uses truncated errorMsg as Justification when no verdict', () => {
      const report = generateReport(JOB_URL, DATE, [scriptFailure])
      expect(report).toContain(scriptFailure.errorMsg)
    })

    it('includes TC ID in the row', () => {
      const report = generateReport(JOB_URL, DATE, [scriptFailure])
      expect(report).toContain('TC97485_21')
    })

    it('includes spec file in the row', () => {
      const report = generateReport(JOB_URL, DATE, [scriptFailure])
      expect(report).toContain('Report_undoredo_authoringClear.spec.js')
    })
  })

  describe('image false alarm row', () => {
    it('has Failure Type = "Image comparison"', () => {
      const report = generateReport(JOB_URL, DATE, [imageFalseAlarm])
      expect(report).toContain('Image comparison')
    })

    it('has Verdict = "False alarm"', () => {
      const report = generateReport(JOB_URL, DATE, [imageFalseAlarm])
      const rows = tableRows(report)
      expect(rows[0]).toContain('False alarm')
    })

    it('has Action = "update image"', () => {
      const report = generateReport(JOB_URL, DATE, [imageFalseAlarm])
      const rows = tableRows(report)
      expect(rows[0]).toContain('update image')
    })

    it('has Spectre Link as [view](url)', () => {
      const report = generateReport(JOB_URL, DATE, [imageFalseAlarm])
      expect(report).toContain('[view](http://spectre/projects/wdio_ci/runs/1034)')
    })

    it('uses verdict.reason as Justification', () => {
      const report = generateReport(JOB_URL, DATE, [imageFalseAlarm])
      expect(report).toContain('Minor pixel diff within threshold')
    })
  })

  describe('image update_baseline row', () => {
    it('has Verdict = "Intentional change"', () => {
      const report = generateReport(JOB_URL, DATE, [imageUpdateBaseline])
      const rows = tableRows(report)
      expect(rows[0]).toContain('Intentional change')
    })

    it('has Action = "update baseline"', () => {
      const report = generateReport(JOB_URL, DATE, [imageUpdateBaseline])
      const rows = tableRows(report)
      expect(rows[0]).toContain('update baseline')
    })

    it('uses verdict.reason as Justification', () => {
      const report = generateReport(JOB_URL, DATE, [imageUpdateBaseline])
      expect(report).toContain('New menubar design shipped in this release')
    })

    it('has Spectre Link with numeric fragment (no test_ prefix)', () => {
      const report = generateReport(JOB_URL, DATE, [imageUpdateBaseline])
      expect(report).toContain('[view](http://10.23.33.4:3000/projects/wdio_ci/runs/887#6382336)')
    })
  })

  describe('image real failure row', () => {
    it('has Verdict = "True failure"', () => {
      const report = generateReport(JOB_URL, DATE, [imageRealFailure])
      const rows = tableRows(report)
      expect(rows[0]).toContain('True failure')
    })

    it('has Action = "fix script"', () => {
      const report = generateReport(JOB_URL, DATE, [imageRealFailure])
      const rows = tableRows(report)
      expect(rows[0]).toContain('fix script')
    })
  })

  describe('image failure with verdict: unknown', () => {
    it('has Verdict = "Unknown"', () => {
      const report = generateReport(JOB_URL, DATE, [imageUnknownVerdict])
      const rows = tableRows(report)
      expect(rows[0]).toContain('Unknown')
    })

    it('has Action = "log issue"', () => {
      const report = generateReport(JOB_URL, DATE, [imageUnknownVerdict])
      const rows = tableRows(report)
      expect(rows[0]).toContain('log issue')
    })
  })

  describe('image failure with no verdict object', () => {
    it('has Verdict = "Unknown"', () => {
      const report = generateReport(JOB_URL, DATE, [imageNoVerdict])
      const rows = tableRows(report)
      expect(rows[0]).toContain('Unknown')
    })

    it('has Action = "log issue"', () => {
      const report = generateReport(JOB_URL, DATE, [imageNoVerdict])
      const rows = tableRows(report)
      expect(rows[0]).toContain('log issue')
    })

    it('uses truncated errorMsg as Justification', () => {
      const report = generateReport(JOB_URL, DATE, [imageNoVerdict])
      expect(report).toContain(imageNoVerdict.errorMsg)
    })
  })

  describe('all failure types mixed', () => {
    it('produces correct number of rows for mixed failures', () => {
      const failures = [scriptFailure, imageFalseAlarm, imageRealFailure]
      const report = generateReport(JOB_URL, DATE, failures)
      const rows = tableRows(report)
      expect(rows).toHaveLength(3)
    })

    it('reports correct total, script, and image comparison counts', () => {
      const failures = [scriptFailure, imageFalseAlarm, imageRealFailure]
      const report = generateReport(JOB_URL, DATE, failures)
      expect(report).toContain('Total failures:** 3')
      expect(report).toContain('1 script')
      expect(report).toContain('2 image comparison')
    })

    it('each row contains the correct TC ID', () => {
      const failures = [scriptFailure, imageFalseAlarm]
      const report = generateReport(JOB_URL, DATE, failures)
      expect(report).toContain('TC97485_21')
      expect(report).toContain('TC12345')
    })
  })

  describe('justification fallback', () => {
    it('uses full errorMsg when no verdict reason', () => {
      const longMsg = 'A'.repeat(150)
      const failure = { tcId: 'TC00001', specFile: 'foo.spec.js', errorMsg: longMsg }
      const report = generateReport(JOB_URL, DATE, [failure])
      expect(report).toContain(longMsg)
    })
  })
})

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Extract data rows from the markdown table (skip header and separator rows). */
function tableRows(report) {
  return report
    .split('\n')
    .filter(line => line.startsWith('|'))
    .filter(line => !line.includes('TC ID'))     // skip header row
    .filter(line => !/^\|[-| ]+\|$/.test(line))  // skip separator row
}

describe('base URL header', () => {
  it('includes base URL in header when provided', () => {
    const report = generateReport(JOB_URL, DATE, [scriptFailure], 'https://test.example.com')
    expect(report).toContain('**Base URL:** https://test.example.com')
  })

  it('does not include base URL line when omitted', () => {
    const report = generateReport(JOB_URL, DATE, [scriptFailure])
    expect(report).not.toContain('**Base URL:**')
  })
})

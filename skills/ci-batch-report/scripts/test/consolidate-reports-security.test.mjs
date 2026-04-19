import { describe, it, expect } from 'vitest'
import { buildConsolidatedReport } from '../consolidate-reports.mjs'

describe('consolidate-reports.mjs injection attack prevention', () => {
  it('should prevent markdown table injection via job names in running jobs section', () => {
    const maliciousJobResults = [
      {
        status: 'running',
        group: 'test|group',
        jobName: 'malicious|job\nname| [![evil](http://evil.com)](http://evil.com) |',
        buildUrl: 'https://build.url|with|pipes\nand-newlines',
        ciUrl: 'https://ci.url',
        baseUrl: 'https://base.url'
      }
    ]

    const report = buildConsolidatedReport(maliciousJobResults, '1.0.0', '2024-01-01')

    // Verify that pipes and newlines are stripped from table content
    expect(report).toContain('| testgroup | maliciousjobname [![evil](http://evil.com)](http://evil.com)  | https://build.urlwithpipesand-newlines | Build in progress')

    // Verify table structure is not broken
    expect(report).toContain('## Running Job Details')
    expect(report).toContain('| Group | Job | Build Link | Note |')

    // Verify no raw injection characters remain in table rows
    expect(report.split('## Running Job Details')[1]).not.toMatch(/\|[^|]*\|[^|]*\|[^|]*\n[^|]/m)
  })

  it('should prevent markdown table injection via job names in aborted jobs section', () => {
    const maliciousJobResults = [
      {
        status: 'aborted',
        group: 'test\ngroup',
        jobName: 'job|with|pipes',
        buildUrl: 'https://build.url\nwith-newlines',
        ciUrl: 'https://ci.url',
        baseUrl: 'https://base.url'
      }
    ]

    const report = buildConsolidatedReport(maliciousJobResults, '1.0.0', '2024-01-01')

    // Verify that pipes and newlines are stripped
    expect(report).toContain('| testgroup | jobwithpipes | https://build.urlwith-newlines | Build aborted')

    // Verify table structure is intact
    expect(report).toContain('## Aborted Job Details')
    expect(report).toContain('| Group | Job | Build Link | Note |')
  })

  it('should prevent markdown table injection in not found jobs section', () => {
    const maliciousJobResults = [
      {
        status: 'not_found',
        group: 'malicious|group\nname',
        jobName: 'job\nwith|newlines|and|pipes',
        ciUrl: 'https://ci.url',
        baseUrl: 'https://base.url'
      }
    ]

    const report = buildConsolidatedReport(maliciousJobResults, '1.0.0', '2024-01-01')

    // Verify that dangerous characters are stripped
    expect(report).toContain('| maliciousgroupname | jobwithnewlinesandpipes | No build found for version 1.0.0')

    // Verify table structure is preserved
    expect(report).toContain('## Not Found Jobs')
    expect(report).toContain('| Group | Job | Note |')
  })

  it('should prevent markdown table injection in passed jobs section', () => {
    const maliciousJobResults = [
      {
        status: 'passed',
        group: 'group|name',
        jobName: 'passed\njob|name',
        buildUrl: 'https://build.url|with|injection\nattempt',
        ciUrl: 'https://ci.url',
        baseUrl: 'https://base.url'
      }
    ]

    const report = buildConsolidatedReport(maliciousJobResults, '1.0.0', '2024-01-01')

    // Verify sanitization in passed jobs table
    expect(report).toContain('| groupname | passedjobname | https://build.urlwithinjectionattempt |')

    // Verify table structure
    expect(report).toContain('## Passed Job Details')
    expect(report).toContain('| Group | Job | Build Link |')
  })

  it('should prevent markdown injection in failed jobs section headers', () => {
    const maliciousJobResults = [
      {
        status: 'failed',
        group: 'failed|group\nname',
        jobName: 'failed\njob|with|pipes',
        ciUrl: 'https://ci.url|malicious\nattempt',
        buildUrl: 'https://build.url\nwith-newlines|pipes',
        baseUrl: 'https://base.url|injection\nattempt',
        failures: []
      }
    ]

    const report = buildConsolidatedReport(maliciousJobResults, '1.0.0', '2024-01-01')

    // Verify sanitization in markdown headers and links
    expect(report).toContain('### failedgroupname / failedjobwithpipes')
    expect(report).toContain('- **CI:** https://ci.urlmaliciousattempt')
    expect(report).toContain('- **Build:** https://build.urlwith-newlinespipes')
    expect(report).toContain('- **Base URL:** https://base.urlinjectionattempt')

    // Verify section header exists
    expect(report).toContain('## Failed Job Details')
  })

  it('should handle mixed injection attempts across multiple job types', () => {
    const maliciousJobResults = [
      {
        status: 'passed',
        group: 'safe-group',
        jobName: 'safe-job',
        buildUrl: 'https://safe.url',
        ciUrl: 'https://ci.url',
        baseUrl: 'https://base.url'
      },
      {
        status: 'running',
        group: 'injection|group',
        jobName: 'malicious\njob|name',
        buildUrl: 'https://evil.url|with|pipes\nand-newlines',
        ciUrl: 'https://ci.url',
        baseUrl: 'https://base.url'
      }
    ]

    const report = buildConsolidatedReport(maliciousJobResults, '1.0.0', '2024-01-01')

    // Verify safe jobs are preserved
    expect(report).toContain('| safe-group | safe-job | https://safe.url |')

    // Verify malicious content is sanitized
    expect(report).toContain('| injectiongroup | maliciousjobname | https://evil.urlwithpipesand-newlines | Build in progress')

    // Verify overall report structure is intact
    expect(report).toContain('# CI Batch Report — v1.0.0')
    expect(report).toContain('## Overall Statistics')
    expect(report).toContain('## Passed Job Details')
    expect(report).toContain('## Running Job Details')
  })

  it('should preserve report functionality while preventing injection', () => {
    const normalJobResults = [
      {
        status: 'passed',
        group: 'web-tests',
        jobName: 'smoke-tests',
        buildUrl: 'https://jenkins.example.com/job/smoke-tests/123',
        ciUrl: 'https://ci.url',
        baseUrl: 'https://base.url'
      },
      {
        status: 'failed',
        group: 'api-tests',
        jobName: 'integration-tests',
        ciUrl: 'https://jenkins.example.com/job/integration-tests/456',
        buildUrl: 'https://jenkins.example.com/job/integration-tests/456/console',
        baseUrl: 'https://api.example.com',
        failures: []
      }
    ]

    const report = buildConsolidatedReport(normalJobResults, '1.2.3', '2024-01-01T12:00:00Z')

    // Verify normal functionality is preserved
    expect(report).toContain('# CI Batch Report — v1.2.3 — 2024-01-01T12:00:00Z')
    expect(report).toContain('| Total Jobs    | 2 |')
    expect(report).toContain('| Passed        | 1 |')
    expect(report).toContain('| Failed        | 1 |')
    expect(report).toContain('| web-tests | smoke-tests | https://jenkins.example.com/job/smoke-tests/123 |')
    expect(report).toContain('### api-tests / integration-tests')
  })
})
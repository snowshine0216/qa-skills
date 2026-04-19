import { describe, it, expect } from 'vitest'
import { validateArtifactFromPath } from '../index.mjs'

describe('Integration: schema validation with real-like data', () => {
  it('validates real-like metadata from analyze-job-report', () => {
    const metadata = {
      jobUrl: 'http://ci.example.com/job/LibraryWeb_Report_Execution/924/',
      date: '2026-04-19',
      baseUrl: 'https://test-app.example.com'
    }

    expect(validateArtifactFromPath('/output/analyze-job-report/job_123/metadata.json', metadata)).toBe(true)
  })

  it('validates real-like script failure from analyze-job-report', () => {
    const failures = [{
      tcId: 'TC_001',
      specFile: 'specs/login.spec.js',
      errorMsg: 'Error: Element not found: [data-testid="login-button"]'
    }]

    expect(validateArtifactFromPath('/output/analyze-job-report/job_123/final-failures.json', failures)).toBe(true)
  })

  it('validates real-like image comparison failure with pending verdict', () => {
    const failures = [{
      tcId: 'TC_002',
      specFile: 'specs/visual/dashboard.spec.js',
      errorMsg: 'Screenshot "dashboard main view" doesn\'t match the baseline. Visit http://spectre.example.com/projects/myapp/runs/456#test_789 for details.',
      spectreUrl: 'http://spectre.example.com/projects/myapp/runs/456#test_789',
      verdict: {
        verdict: 'pending',
        reason: 'awaiting orchestrator vision analysis'
      },
      images: {
        baselineImg: '/tmp/screenshots/dashboard_baseline.png',
        actualImg: '/tmp/screenshots/dashboard_actual.png',
        diffImg: '/tmp/screenshots/dashboard_diff.png',
        spectreStatus: 'ok'
      }
    }]

    expect(validateArtifactFromPath('/output/analyze-job-report/job_123/final-failures.json', failures)).toBe(true)
  })

  it('validates real-like image comparison failure with orchestrator verdict', () => {
    const failures = [{
      tcId: 'TC_003',
      specFile: 'specs/visual/navigation.spec.js',
      errorMsg: 'Screenshot "nav bar collapsed" doesn\'t match the baseline. Visit http://spectre.example.com/projects/myapp/runs/456#test_790 for details.',
      spectreUrl: 'http://spectre.example.com/projects/myapp/runs/456#test_790',
      verdict: {
        verdict: 'update_baseline',
        reason: 'intentional UI change - new navigation design'
      },
      images: {
        baselineImg: '/tmp/screenshots/nav_baseline.png',
        actualImg: '/tmp/screenshots/nav_actual.png',
        diffImg: '/tmp/screenshots/nav_diff.png',
        spectreStatus: 'ok'
      }
    }]

    expect(validateArtifactFromPath('/output/analyze-job-report/job_123/final-failures.json', failures)).toBe(true)
  })

  it('validates mixed failure types in same array', () => {
    const failures = [
      {
        tcId: 'TC_SCRIPT_001',
        specFile: 'specs/functional/login.spec.js',
        errorMsg: 'Error: Button not found'
      },
      {
        tcId: 'TC_VISUAL_001',
        specFile: 'specs/visual/header.spec.js',
        errorMsg: 'Screenshot doesn\'t match. Visit http://spectre.example.com/runs/1#test_1 for details.',
        spectreUrl: 'http://spectre.example.com/runs/1#test_1',
        verdict: {
          verdict: 'false_alarm',
          reason: 'minor anti-aliasing difference'
        }
      }
    ]

    expect(validateArtifactFromPath('/output/analyze-job-report/job_123/final-failures.json', failures)).toBe(true)
  })
})
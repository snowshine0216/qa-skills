import { describe, expect, it } from 'vitest'
import { buildScenario2RunManifest } from '../../lib/scenario2/run-manifest.mjs'

const locale = {
  locale: 'fr-BE',
  language: 'French (Belgium)',
  user: 'aexpm_fr-BE',
  pass: 'secret',
  url: 'https://example.com/app',
  numberFormat: '1.234.567,89',
  datetimeFormat1: 'd/MM/yyyy HH:mm:ss',
  datetimeFormat2: 'yyyy-MM-dd HH:mm:ss',
}

const objects = {
  dashboardAuthoring: { name: 'D11_Dash_Auth' },
  reportAuthoring: { name: 'R01_Year/Dat/Cost/Rev' },
  libraryToolbar: { name: 'D20_Bookmark+Share' },
  expected: {
    dashboardFilterDate: '2021-05-15',
    reportPromptDate: '2020-05-12',
    reportPromptNumber: '12345.67',
  },
}

describe('buildScenario2RunManifest', () => {
  it('puts named agents on canonical dispatch envelopes', () => {
    const { manifest, outputDirs } = buildScenario2RunManifest({
      locales: [locale],
      objects,
      base: '/tmp/locale-s2',
      headless: true,
      runDate: '2026-08-25T00:00:00.000Z',
      playwrightConfigPath: '/repo/playwright.config.json',
    })

    expect(outputDirs).toEqual(['/tmp/locale-s2/fr-BE'])
    expect(manifest.sequential).toBe(true)
    expect(manifest.requests).toHaveLength(2)
    expect(manifest.requests.map(request => request.dispatch.agentName)).toEqual([
      'locale-playwright-runner',
      'locale-summary-generator',
    ])
    expect(manifest.requests.every(request => !('openclaw' in request))).toBe(true)
    expect(manifest.requests.every(request => !('agentName' in request.dispatch.args))).toBe(true)
    expect(manifest.requests[0].dispatch.args.task).not.toContain('--headed')
    expect(manifest.requests[0].dispatch.args.task).toContain('Browser mode: Headless On')
    expect(manifest.requests[1].dispatch.args.task).toContain('Pass/Fail Matrix')
  })
})

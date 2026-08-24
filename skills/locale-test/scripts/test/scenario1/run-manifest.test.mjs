import { describe, expect, it } from 'vitest'
import { buildScenario1RunManifest } from '../../lib/scenario1/run-manifest.mjs'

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

describe('buildScenario1RunManifest', () => {
  it('puts named agents on canonical dispatch envelopes', () => {
    const { manifest, outputDirs } = buildScenario1RunManifest({
      locales: [locale],
      dashboard: { id: 'DASH123', name: 'Test Dashboard' },
      outputBase: '/tmp/locale-s1',
      runDate: '2026-08-25T00:00:00.000Z',
      playwrightConfigPath: '/repo/playwright.config.json',
    })

    expect(outputDirs).toEqual(['/tmp/locale-s1/fr-BE'])
    expect(manifest.sequential).toBe(true)
    expect(manifest.requests).toHaveLength(2)
    expect(manifest.requests.map(request => request.dispatch.agentName)).toEqual([
      'locale-playwright-runner',
      'locale-summary-generator',
    ])
    expect(manifest.requests.every(request => !('openclaw' in request))).toBe(true)
    expect(manifest.requests.every(request => !('agentName' in request.dispatch.args))).toBe(true)
    expect(manifest.requests[0].dispatch.args.task).toContain('Session name: locale-s1-fr-be')
    expect(manifest.requests[1].dispatch.args.task).toContain('Pass/Fail Matrix')
  })
})

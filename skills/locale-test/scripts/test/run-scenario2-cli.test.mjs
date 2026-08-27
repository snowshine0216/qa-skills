import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const runner = new URL('../run-scenario2.mjs', import.meta.url).pathname

function fixtureConfig(root) {
  const path = join(root, 'locales.json')
  writeFileSync(path, JSON.stringify({
    scenario2: {
      dashboardAuthoring: { name: 'D11_Dash_Auth' },
      reportAuthoring: { name: 'R01_Year/Dat/Cost/Rev' },
      libraryToolbar: { name: 'D20_Bookmark+Share' },
      expected: {
        dashboardFilterDate: '2021-05-15',
        reportPromptDate: '2020-05-12',
        reportPromptNumber: '12345.67',
      },
    },
    locales: [
      {
        locale: 'en-US', language: 'English (United States)', user: 'administrator', pass: '1',
        url: 'https://example.com/app', numberFormat: '1,234,567.89',
        datetimeFormat1: 'M/d/yyyy h:mm:ss AM/PM', datetimeFormat2: 'yyyy-MM-dd h:mm:ss AM/PM',
      },
      {
        locale: 'zh-CN', language: 'Chinese (Simplified)', user: 'aexpm_zh-CN', pass: '1',
        url: 'https://example.com/app', numberFormat: '1,234,567.89',
        datetimeFormat1: 'yyyy-M-d H:mm:ss', datetimeFormat2: 'yyyy-MM-dd H:mm:ss',
      },
    ],
  }))
  return path
}

describe('run-scenario2 CLI', () => {
  it('builds one Playwright locale task plus a Scenario 1-style summary task', () => {
    const root = mkdtempSync(join(tmpdir(), 'locale-s2-'))
    const outputRoot = join(root, 'output')
    const result = spawnSync(process.execPath, [
      runner,
      '--locale', 'en-US',
      '--config', fixtureConfig(root),
      '--output-root', outputRoot,
      '--headed',
    ], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

    expect(result.status).toBe(0)
    const manifestPath = result.stdout.match(/SPAWN_MANIFEST:\s*(.+)/)?.[1]?.trim()
    expect(manifestPath).toBeTruthy()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

    expect(manifest.sequential).toBe(true)
    expect(manifest.requests).toHaveLength(2)
    expect(manifest.requests[0]).not.toHaveProperty('openclaw')
    expect(manifest.requests[0].dispatch.agentName).toBe('locale-playwright-runner')
    expect(manifest.requests[0].dispatch.args).not.toHaveProperty('agentName')
    expect(manifest.requests[0].dispatch.args.task).toContain('playwright-cli')
    expect(manifest.requests[0].dispatch.args.task).toContain('--headed')
    expect(manifest.requests[0].dispatch.args.task).toContain('Validation Results')
    expect(manifest.requests[0].dispatch.args.task).toContain('D20_Bookmark+Share')
    expect(manifest.requests[0].dispatch.args.task).toContain('Library Favorite blade UI language')
    expect(manifest.requests[0].dispatch.args.task).toContain('resize 1920 1080')
    expect(manifest.requests[0].dispatch.args.task).not.toContain('filterPanelDatetimeObservation')
    expect(manifest.requests[0].dispatch.args.task).not.toContain('- Report Filter panel datetime format')
    expect(manifest.requests[0].dispatch.args.task).toContain('Report prompt date format: M/d/yyyy')
    expect(manifest.requests[1]).not.toHaveProperty('openclaw')
    expect(manifest.requests[1].dispatch.agentName).toBe('locale-summary-generator')
    expect(manifest.requests[1].dispatch.args).not.toHaveProperty('agentName')
    expect(manifest.requests[1].dispatch.args.task).toContain('Pass/Fail Matrix')
    expect(manifest.requests[0].dispatch.args.task).not.toContain('zh-CN')
  })
})

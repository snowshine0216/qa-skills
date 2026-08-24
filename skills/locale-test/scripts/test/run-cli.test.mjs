import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const runner = new URL('../run.mjs', import.meta.url).pathname
const playwrightConfig = new URL('../../playwright.config.json', import.meta.url).pathname

function fixtureConfig(root) {
  const path = join(root, 'locales.json')
  writeFileSync(path, JSON.stringify({
    dashboard: { id: 'DASH123', name: 'Test Dashboard' },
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

function isolatedEnvironment(overrides = {}) {
  const env = { ...process.env, ...overrides }
  delete env.QA_SKILLS_MAIN_ROOT
  delete env.LOCALE_TEST_LOCALE
  delete env.LOCALE_TEST_CONFIG
  delete env.LOCALE_TEST_OUTPUT_ROOT
  return { ...env, ...overrides }
}

function runCli(root, args, env = {}) {
  return spawnSync(process.execPath, [runner, ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
    env: isolatedEnvironment(env),
  })
}

function readManifest(result) {
  const manifestPath = result.stdout.match(/SPAWN_MANIFEST:\s*(.+)/)?.[1]?.trim()
  expect(manifestPath).toBeTruthy()
  return { manifestPath, manifest: JSON.parse(readFileSync(manifestPath, 'utf8')) }
}

describe('run Scenario 1 CLI', () => {
  it('builds one selected locale request plus one summary without resolving a main root', () => {
    const root = mkdtempSync(join(tmpdir(), 'locale-s1-single-'))
    const outputRoot = join(root, 'explicit-output')
    const result = runCli(root, [
      '--locale', 'en-US',
      '--config', fixtureConfig(root),
      '--output-root', outputRoot,
    ])

    expect(result.status).toBe(0)
    const { manifestPath, manifest } = readManifest(result)
    expect(dirname(dirname(manifestPath))).toBe(outputRoot)
    expect(basename(dirname(manifestPath))).toMatch(/^\d{8}-\d{6}-scenario1$/)
    expect(manifest.sequential).toBe(true)
    expect(manifest.requests).toHaveLength(2)
    expect(manifest.requests[0].dispatch.args.label).toBe('locale-test-en-US')
    expect(manifest.requests[0].dispatch.agentName).toBe('locale-playwright-runner')
    expect(manifest.requests[0].dispatch.args).not.toHaveProperty('agentName')
    expect(manifest.requests[0].dispatch.args.task).toContain('Session name: locale-s1-en-us')
    expect(manifest.requests[0].dispatch.args.task).toContain(`Playwright config: ${playwrightConfig}`)
    expect(manifest.requests[0].dispatch.args.task).not.toContain('zh-CN')
    expect(manifest.requests[1].dispatch.agentName).toBe('locale-summary-generator')
    expect(manifest.requests[1].dispatch.args).not.toHaveProperty('agentName')
  })

  it('builds all configured locale requests plus one summary by default', () => {
    const root = mkdtempSync(join(tmpdir(), 'locale-s1-all-'))
    const result = runCli(root, [
      '--config', fixtureConfig(root),
      '--output-root', join(root, 'explicit-output'),
    ])

    expect(result.status).toBe(0)
    const { manifest } = readManifest(result)
    expect(manifest.requests).toHaveLength(3)
    expect(manifest.requests.slice(0, 2).map(request => request.dispatch.args.label))
      .toEqual(['locale-test-en-US', 'locale-test-zh-CN'])
  })

  it('supports equivalent environment options', () => {
    const root = mkdtempSync(join(tmpdir(), 'locale-s1-env-'))
    const result = runCli(root, [], {
      LOCALE_TEST_LOCALE: 'zh-CN',
      LOCALE_TEST_CONFIG: fixtureConfig(root),
      LOCALE_TEST_OUTPUT_ROOT: join(root, 'env-output'),
    })

    expect(result.status).toBe(0)
    const { manifest } = readManifest(result)
    expect(manifest.requests).toHaveLength(2)
    expect(manifest.requests[0].dispatch.args.label).toBe('locale-test-zh-CN')
  })

  it('prints help without requiring config or main-root resolution', () => {
    const root = mkdtempSync(join(tmpdir(), 'locale-s1-help-'))
    const result = runCli(root, ['--help'])

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Usage: run.sh [--locale CODE] [--config ABS] [--output-root ABS] [--help]')
    expect(result.stdout).not.toContain('SPAWN_MANIFEST:')
  })

  it.each([
    [['--locale', 'fr-FR'], 'Unknown locale: fr-FR'],
    [['--config', 'relative.json'], '--config must be an absolute path'],
    [['--output-root', 'relative-output'], '--output-root must be an absolute path'],
    [['--unknown'], 'Unknown option: --unknown'],
  ])('rejects invalid invocation %j', (extraArgs, message) => {
    const root = mkdtempSync(join(tmpdir(), 'locale-s1-invalid-'))
    const result = runCli(root, [
      ...extraArgs,
      ...(extraArgs.includes('--config') ? [] : ['--config', fixtureConfig(root)]),
      ...(extraArgs.includes('--output-root') ? [] : ['--output-root', join(root, 'output')]),
    ])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain(message)
    expect(result.stdout).not.toContain('SPAWN_MANIFEST:')
  })
})

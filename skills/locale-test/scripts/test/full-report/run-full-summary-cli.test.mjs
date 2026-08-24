import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const runner = new URL('../../run-full-summary.mjs', import.meta.url).pathname

function writeLocale(runDir, locale, count) {
  const localeDir = join(runDir, locale)
  mkdirSync(localeDir, { recursive: true })
  writeFileSync(join(localeDir, 'report.md'), `# ${locale}\n`)
  writeFileSync(join(localeDir, 'validation.json'), JSON.stringify({
    passed: true,
    checks: Array.from({ length: count }, (_, index) => ({
      name: `check ${index + 1}`,
      passed: true,
      detail: `reason ${index + 1}`,
    })),
    findings: [],
  }))
}

describe('run-full-summary CLI', () => {
  it('writes only the dispatch manifest and locale output directories', () => {
    const root = mkdtempSync(join(tmpdir(), 'locale-full-cli-'))
    const scenario1Run = join(root, 'scenario1')
    const scenario2Run = join(root, 'scenario2')
    const outputDir = join(root, 'full')
    writeLocale(scenario1Run, 'en-US', 14)
    writeLocale(scenario2Run, 'en-US', 34)

    const result = spawnSync(process.execPath, [
      runner,
      '--scenario1-run', scenario1Run,
      '--scenario2-run', scenario2Run,
      '--output-dir', outputDir,
    ], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

    expect(result.status).toBe(0)
    const manifestPath = result.stdout.match(/SPAWN_MANIFEST:\s*(.+)/)?.[1]?.trim()
    expect(manifestPath).toBe(join(outputDir, 'spawn_manifest.json'))
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests).toHaveLength(2)
    expect(manifest.requests[0].dispatch.args.output_file).toBe(join(outputDir, 'en-US', 'summary.md'))
    expect(manifest.requests[1].dispatch.args.output_file).toBe(join(outputDir, 'summary.md'))
  })
})

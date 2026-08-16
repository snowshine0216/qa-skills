import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'
import { STAGE6_CAPTURES, STAGE6_JOURNEYS } from '../stageTrust/registry.mjs'
import { required } from '../stage4/options.mjs'
import { normalizePlaywrightReportText } from './playwright-report.mjs'

const usage = 'write-stage-6-browser-manifest requires --exact-commit --exact-tree --playwright-report --accessibility-report --capture-dir --output'

const readText = (runtime, path) => runtime.readText ? runtime.readText(path) : readFile(path, 'utf8')

const countImpact = (scans, impact) => scans.reduce(
  (count, scan) => count + scan.violations.filter((item) => item.impact === impact).length,
  0,
)

export const buildBrowserManifest = async (args, runtime = {}) => {
  const options = required(args, [
    '--exact-commit', '--exact-tree', '--playwright-report',
    '--accessibility-report', '--capture-dir', '--output',
  ], usage)
  const reportPath = options['--playwright-report']
  const report = normalizePlaywrightReportText(await readText(runtime, reportPath))
  await writeFile(reportPath, report)
  const accessibilityBytes = await readText(runtime, options['--accessibility-report'])
  const accessibility = JSON.parse(accessibilityBytes)
  const captures = Object.fromEntries(await Promise.all(STAGE6_CAPTURES.map(async (name) => [
    name,
    sha256(await readFile(join(options['--capture-dir'], name), 'utf8')),
  ])))
  const scanSha = Object.fromEntries(STAGE6_JOURNEYS.map((journey) => {
    const scan = (accessibility.scans ?? []).find((item) => item.journey === journey)
    return [journey, sha256(canonicalJson(scan))]
  }))
  const manifest = {
    schemaVersion: 'customer-defect-triage/playwright-capture-accessibility-manifest/v1',
    candidateCommit: options['--exact-commit'],
    candidateTree: options['--exact-tree'],
    playwrightReportSha256: sha256(report),
    outputDir: 'output/playwright/customer-defect-triage',
    testFile: 'skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs',
    captures,
    accessibilitySha256: sha256(accessibilityBytes),
    accessibilityScanSha256s: scanSha,
    accessibility: {
      scanCount: STAGE6_JOURNEYS.length,
      seriousFindingCount: countImpact(accessibility.scans ?? [], 'serious'),
      criticalFindingCount: countImpact(accessibility.scans ?? [], 'critical'),
    },
  }
  const output = options['--output']
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`)
  return { path: output, manifest }
}

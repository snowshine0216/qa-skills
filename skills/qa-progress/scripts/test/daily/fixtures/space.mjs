import { mkdtempSync, realpathSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runQaProgressCli } from '../../../lib/core/cli.mjs'
export const NOW = '2026-10-25T17:56:20+08:00'
export const request = overrides => ({ runId: 'daily-fixture', now: NOW, actor: 'fixture-reporter', principal: 'fixture-reader', sources: [], ...overrides })
export async function render({ report, reportDir }) {
  mkdirSync(join(reportDir, 'assets'), { recursive: true })
  const htmlPath = join(reportDir, 'index.html'), css = join(reportDir, 'assets', 'style.css')
  writeFileSync(htmlPath, `<html><body>${report.runId}</body></html>`)
  writeFileSync(css, 'body{color:black}')
  return { htmlPath, assetPaths: [css] }
}
export function space() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'qa-daily-'))
  let sequence = 0
  const file = value => { const path = join(root, `input-${++sequence}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  const cli = (input, sourcePackage = { schema: 'qa-progress-source-package/v1' }, deps = {}) => runQaProgressCli([
    'daily', '--input', file(input), '--fixture-root', join(root, 'store'), '--source-package', file(sourcePackage)],
  { env: {}, localConfig: () => ({}), dailyRenderer: render, ...deps })
  return { root, file, cli, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

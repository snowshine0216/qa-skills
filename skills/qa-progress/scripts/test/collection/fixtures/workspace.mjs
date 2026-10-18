import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runQaProgressCli } from '../../../lib/core/cli.mjs'

export const PERIOD_START = '2026-10-01T00:00:00+08:00'
export const FIRST_CAPTURE = '2026-10-13T10:00:00+08:00'
export const SECOND_CAPTURE = '2026-10-14T10:00:00+08:00'
export const SOURCES = [{ sourceId: 'customer-rca' }, { sourceId: 'feature-obligations', releases: ['26.10', '26.11', '26.12'] }]

export function collectRequest(now, overrides = {}) {
  return { now, actor: 'qa-progress-collector', principal: 'fixture-package-reader', periodStart: PERIOD_START,
    sources: SOURCES, ...overrides }
}

// A real temporary evidence store and input directory per test.
export function workspace() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'qa-progress-'))
  const store = join(root, 'store')
  let sequence = 0
  const file = value => { sequence += 1; const path = join(root, `input-${sequence}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  const collect = (request, sourcePackage) => runQaProgressCli(['collect', '--input', file(request),
    '--fixture-root', store, '--source-package', file(sourcePackage)])
  const status = request => runQaProgressCli(['status', '--input', file(request), '--fixture-root', store])
  const backfill = request => runQaProgressCli(['backfill', '--input', file(request), '--fixture-root', store])
  return { root, store, collect, status, backfill, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

import { mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, statSync, rmSync, existsSync } from 'node:fs'
import { join, relative, isAbsolute } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'
import { withStoreLock, withStoreLockAsync } from '../../../../../lib/q4-workflow/evidence/atomic.mjs'
import { assertSafeContent, assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
export const hash = bytes => createHash('sha256').update(bytes).digest('hex')
export const json = path => JSON.parse(readFileSync(path, 'utf8'))
export function saveJson(path, value) {
  assertSafeContent(value)
  assertNoLinks(path)
  assertNoLinks(`${path}.tmp`)
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(`${path}.tmp`, JSON.stringify(value, null, 2) + '\n')
  renameSync(`${path}.tmp`, path)
}
export function packagePaths(root, runId) {
  const runDir = resolveAuthoritativeOutputPath(root, 'qa-progress', 'daily', 'runs', runId)
  return { runDir, reportPath: join(runDir, 'reports/report.json'), htmlPath: join(runDir, 'reports/index.html'),
    zipPath: join(runDir, 'reports.zip'), manifestPath: join(runDir, 'ledger/manifest.json') }
}
const files = root => readdirSync(root).flatMap(name => {
  const path = assertNoLinks(join(root, name))
  return statSync(path).isDirectory() ? files(path) : [path]
})
export function verifiedPackage(paths) {
  if (!existsSync(paths.manifestPath)) return false
  const manifest = json(paths.manifestPath)
  for (const file of manifest.files) {
    if (hash(readFileSync(join(paths.runDir, file.path))) !== file.sha256) throw new Error('INTEGRITY_FAILURE')
  }
  return manifest.complete === true
}
export async function publishPackage({ paths, report, render, fault }) {
  const staging = join(paths.runDir, 'work/reports')
  rmSync(staging, { recursive: true, force: true })
  mkdirSync(staging, { recursive: true })
  const rendered = await render({ report, reportDir: staging })
  if (rendered.htmlPath !== join(staging, 'index.html')) throw new Error('INVALID_DAILY_RENDER')
  validateRendered(staging, rendered)
  saveJson(join(staging, 'report.json'), report)
  saveJson(join(staging, 'confirmation.json'), report.confirmation)
  fault?.('before-reports')
  rmSync(join(paths.runDir, 'reports'), { recursive: true, force: true })
  renameSync(staging, join(paths.runDir, 'reports'))
  const temporaryZip = join(paths.runDir, 'package.zip')
  rmSync(temporaryZip, { force: true })
  execFileSync('/usr/bin/zip', ['-qr', temporaryZip, 'reports'], { cwd: paths.runDir })
  renameSync(temporaryZip, paths.zipPath)
  const included = ['context', 'source', 'reports'].flatMap(dir => files(join(paths.runDir, dir))).concat(paths.zipPath)
  saveJson(paths.manifestPath, { schema: 'qa-progress-daily-manifest/v1', runId: report.runId, complete: true,
    status: report.status, provenance: report.provenance, sources: report.sources,
    reportId: `qa-progress-daily:${report.runId}`, batchId: report.confirmation.batchId,
    files: included.map(path => ({ path: relative(paths.runDir, path), sha256: hash(readFileSync(path)) })) })
  verifiedPackage(paths)
  fault?.('before-latest')
  publishLatest(paths, report)
}
export async function withRunLock(paths, action) {
  mkdirSync(assertNoLinks(paths.runDir), { recursive: true })
  return withStoreLockAsync(paths.runDir, action)
}

export function publishLatest(paths, report, { fault = () => {} } = {}) {
  const path = join(paths.runDir, '../../latest.json')
  const root = assertNoLinks(join(paths.runDir, '../../ledger/latest-publisher'))
  mkdirSync(root, { recursive: true })
  return withStoreLock(root, () => {
    fault('latest-locked')
    const previous = existsSync(path) ? json(path) : null
    if (previous && Date.parse(previous.generatedAt) > Date.parse(report.generatedAt)) return
    saveJson(path, { runId: report.runId, generatedAt: report.generatedAt, paths })
  })
}
function validateRendered(staging, rendered) {
  if (!Array.isArray(rendered.assetPaths)) throw new Error('INVALID_DAILY_RENDER')
  for (const path of rendered.assetPaths) {
    if (typeof path !== 'string') throw new Error('INVALID_DAILY_RENDER')
    const offset = relative(join(staging, 'assets'), path)
    if (!offset || offset.startsWith('..') || isAbsolute(offset)) throw new Error('INVALID_DAILY_RENDER')
  }
  for (const path of [rendered.htmlPath, ...rendered.assetPaths]) readFileSync(assertNoLinks(path))
  files(staging)
}


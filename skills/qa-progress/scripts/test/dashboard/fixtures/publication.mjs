import { spawn } from 'node:child_process'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { reviewPaths } from '../../../lib/dashboard/registry.mjs'

export function publicationFixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'review-publication-')))
  const snapshots = ['first', 'second'].map(id => {
    const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: id,
      observedAt: '2026-10-26T00:00:00Z', items: [{ id, key: id, kind: 'membership', stream: 'rtt' }] })
    writeFileSync(join(root, `${id}.json`), bytes)
    return { bytes, source: { id, type: 'item-snapshot', path: `${id}.json`, sha256: sha256(bytes) } }
  })
  const sources = snapshots.map(snapshot => snapshot.source)
  const manifestPath = join(root, 'manifest.json')
  writeFileSync(manifestPath, JSON.stringify({ schema: 'qa-progress-dashboard-intake/v1', sources }))
  return { root, ...reviewPaths(root), sources, manifestPath,
    sourceBytes: () => sources.map(source => readFileSync(join(root, source.path), 'utf8')),
    originalBytes: snapshots.map(snapshot => snapshot.bytes),
    registryIds: () => JSON.parse(readFileSync(reviewPaths(root).registryPath)).sources.map(source => source.id),
    cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

export function publicationChild({ operation = 'rebuild', root, pausePath = '', manifestPath = '', dbPath = '' }) {
  const child = spawn(process.execPath, [new URL('./publication-child.mjs', import.meta.url).pathname,
    operation, root, pausePath, manifestPath, dbPath], { stdio: ['pipe', 'pipe', 'pipe'] })
  let stdout = '', stderr = ''
  const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
  const done = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, stdout, stderr }) })
  })
  const ready = new Promise((resolve, reject) => {
    child.stdout.on('data', data => { stdout += data; if (stdout.includes('READ\n')) resolve() })
    child.once('error', reject)
    child.once('close', () => reject(new Error(`Child closed before pause: ${stderr}`)))
  })
  // A non-paused child is consumed through done only.
  ready.catch(() => {})
  child.stderr.on('data', data => { stderr += data })
  return { ready, done, release: () => child.stdin.end('x'),
    stop: async () => { child.kill('SIGKILL'); await done } }
}

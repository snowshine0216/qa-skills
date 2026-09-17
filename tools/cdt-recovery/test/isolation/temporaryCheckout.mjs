import { execFileSync } from 'node:child_process'
import {
  copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const POISON_CURRENT = {
  schemaVersion: 'customer-defect-trends-current/v1',
  snapshotId: 'poisoned-live-snapshot',
  reviewRevision: 99,
  population: 9999,
  refreshStatus: 'failed',
}

const POISON_MANAGER = {
  strip: { population: 9999 },
  health: { availability: 'failed', snapshotId: 'poisoned-live-snapshot' },
}

function extractHeadArchive(repoRoot, destination) {
  const tarPath = join(destination, '.head.tar')
  execFileSync('git', ['archive', '--format=tar', '-o', tarPath, 'HEAD'], { cwd: repoRoot })
  execFileSync('tar', ['-xf', tarPath, '-C', destination])
  unlinkSync(tarPath)
}

function writePoisonedTrends(tempCheckout) {
  const trends = join(tempCheckout, 'output', 'customer-defect-trends')
  const poisonedCurrent = join(trends, 'CURRENT.json')
  const poisonedManager = join(trends, 'projections', 'manager.json')
  mkdirSync(dirname(poisonedManager), { recursive: true })
  writeFileSync(poisonedCurrent, `${JSON.stringify(POISON_CURRENT, null, 2)}\n`)
  writeFileSync(poisonedManager, `${JSON.stringify(POISON_MANAGER, null, 2)}\n`)
  return { poisonedCurrent, poisonedManager }
}

function placeRecorder(tempCheckout, recorderSource) {
  const recorderPath = join(tempCheckout, 'tools', 'cdt-recovery', 'test', 'isolation', 'readRecorder.mjs')
  mkdirSync(dirname(recorderPath), { recursive: true })
  copyFileSync(recorderSource, recorderPath)
  return recorderPath
}

export function createTemporaryCheckout({ repoRoot, nodeModules, recorderSource }) {
  const tempCheckout = mkdtempSync(join(tmpdir(), 'cdt-isolation-checkout-'))
  const home = mkdtempSync(join(tmpdir(), 'cdt-isolation-home-'))
  extractHeadArchive(repoRoot, tempCheckout)
  symlinkSync(nodeModules, join(tempCheckout, 'node_modules'))
  const poisoned = writePoisonedTrends(tempCheckout)
  const recorderPath = placeRecorder(tempCheckout, recorderSource)
  const cleanup = () => {
    rmSync(tempCheckout, { recursive: true, force: true })
    rmSync(home, { recursive: true, force: true })
  }
  return { tempCheckout, home, recorderPath, ...poisoned, cleanup }
}

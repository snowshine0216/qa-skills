import { cp, mkdir, readFile, rm, stat } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { atomicJson } from '../biIntake/store.mjs'
import { readPreviousHourProjection } from './hourProjection.mjs'

const readJson = async (path) => {
  try { return JSON.parse(await readFile(path, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
}

const exists = async (path) => {
  try { await stat(path); return true }
  catch (error) { if (error.code === 'ENOENT') return false; throw error }
}

const alive = (pid) => {
  try { process.kill(pid, 0); return true }
  catch (error) { return error.code !== 'ESRCH' }
}

async function acquire(root) {
  await mkdir(root, { recursive: true })
  const lock = join(root, 'lock')
  try { await mkdir(lock) }
  catch (error) {
    if (error.code !== 'EEXIST') throw error
    const owner = await readJson(join(lock, 'owner.json'))
    if (!owner || alive(owner.pid)) throw Object.assign(
      new Error('Hour publication is held by a live owner'), { code: 'HOUR_PUBLICATION_BUSY' })
    await rm(lock, { recursive: true })
    await mkdir(lock)
  }
  await atomicJson(join(lock, 'owner.json'), { pid: process.pid })
  return lock
}

const mutablePaths = (runId) => [
  'runtime/source', `runs/${runId}`, 'bi-intake/current.json',
  `bi-intake/runs/${runId}`, 'runtime/hours/attention-notices.json',
  'runtime/hours/scope-notices.json',
]

async function snapshot(outputDir, root, runId) {
  const id = randomUUID()
  const backup = join(root, id)
  await mkdir(backup)
  const paths = []
  for (const [index, path] of mutablePaths(runId).entries()) {
    const present = await exists(join(outputDir, path))
    if (present) await cp(join(outputDir, path), join(backup, String(index)), { recursive: true })
    paths.push({ path, present, index })
  }
  const journal = { id, backup, paths }
  await atomicJson(join(root, 'pending.json'), journal)
  return journal
}

async function settle(outputDir, root, journal) {
  const published = await readPreviousHourProjection(join(outputDir, 'runtime/hours'))
  if (published?.publicationId !== journal.id) {
    for (const entry of journal.paths) {
      const target = join(outputDir, entry.path)
      const failed = !entry.present && entry.path.startsWith('runs/')
        ? await readJson(join(target, 'state.json')) : null
      await rm(target, { recursive: true, force: true })
      if (failed) await atomicJson(join(target, 'state.json'), { ...failed,
        status: 'hour_publication_failed', hourPublicationFailed: true,
        sourceCursor: { watermark: null }, highWaterMarks: null,
        ingestedIssues: [], notified: false, runReportPath: null,
      })
      if (entry.present) await cp(join(journal.backup, String(entry.index)), target, { recursive: true })
    }
  }
  await rm(join(root, 'pending.json'), { force: true })
  await rm(journal.backup, { recursive: true, force: true })
}

// The joined projection's atomic rename is the commit point. Interrupted attempts
// restore prepared source cursors/records/queues before another discovery starts.
export async function withHourPublication({ outputDir, runId }, publish, onFailure) {
  const root = join(outputDir, 'runtime/hour-publication')
  const lock = await acquire(root)
  try {
    const pending = await readJson(join(root, 'pending.json'))
    if (pending) await settle(outputDir, root, pending)
    const journal = await snapshot(outputDir, root, runId)
    let result
    try { result = await publish(journal.id) }
    catch (error) {
      await settle(outputDir, root, journal)
      if (onFailure) return await onFailure(error)
      throw error
    }
    await settle(outputDir, root, journal)
    return result
  } finally {
    await rm(lock, { recursive: true, force: true })
  }
}

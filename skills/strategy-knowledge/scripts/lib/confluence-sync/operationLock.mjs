import { randomUUID } from 'node:crypto'
import { mkdir, open, readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'

const processIsAlive = pid => {
  if (!Number.isSafeInteger(pid) || pid < 1) return false
  try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' }
}
const readOwner = async path => {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
}

export function createSyncOperationLock({ syncRoot, now = () => new Date().toISOString() }) {
  const path = join(syncRoot, 'operation.lock')
  const acquire = async ({ runId, mode }) => {
    await mkdir(syncRoot, { recursive: true })
    const token = randomUUID()
    const owner = { schema_version: 1, run_id: runId, mode, pid: process.pid, token, acquired_at: now() }
    const claim = async () => {
      const handle = await open(path, 'wx')
      await handle.writeFile(`${JSON.stringify(owner, null, 2)}\n`)
      await handle.close()
    }
    try { await claim() } catch (error) {
      if (error.code !== 'EEXIST') throw error
      const current = await readOwner(path)
      if (current && !processIsAlive(current.pid)) { await unlink(path); await claim() }
      else throw new Error(`An active sync already exists: ${current?.run_id ?? 'unknown'}`)
    }
    return {
      owner,
      release: async () => {
        const current = await readOwner(path)
        if (current?.token === token) await unlink(path)
      },
    }
  }
  return { acquire, current: () => readOwner(path) }
}

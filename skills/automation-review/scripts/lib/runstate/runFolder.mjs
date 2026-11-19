// Run-folder file I/O: atomic writes (temp file + rename), directory listing,
// and the `fs` member of the adapter `io`.
import { mkdir, readdir, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'

export const writeTextAtomic = async (path, text) => {
  await mkdir(dirname(path), { recursive: true })
  const tmp = join(dirname(path), `.${randomUUID()}.tmp`)
  await writeFile(tmp, text, { mode: 0o600 })
  await rename(tmp, path)
}

export const writeJsonAtomic = (path, value) => writeTextAtomic(path, `${JSON.stringify(value, null, 2)}\n`)

/**
 * Save run.json atomically, then call ctx.afterStateSaved(run) when set (TEST SEAM only: the
 * crash/resume test throws there to stop the command right after a state is saved).
 * @param {{ runDir: string, afterStateSaved?: (run) => unknown }} ctx
 */
export const saveRun = async (ctx, run) => {
  await writeJsonAtomic(join(ctx.runDir, 'run.json'), run)
  if (typeof ctx.afterStateSaved === 'function') await ctx.afterStateSaved(run)
  return run
}

/** Entry names of `dir`, or [] when it does not exist. */
export const listNames = async (dir) => {
  try {
    return await readdir(dir)
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

export const createFsIo = () => Object.freeze({ writeText: writeTextAtomic })

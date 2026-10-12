import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { digestBytes } from './codec.mjs'
import { assertNoLinks } from './safety.mjs'

// All filesystem effects are isolated here. A verified temporary document is
// atomically published; failure after publish restores the previous document.
export function publishAtomic(path, bytes, fault = () => {}) {
  const temporary = path + '.' + randomUUID() + '.pending'
  const previous = existsSync(path) ? readFileSync(path) : null
  let published = false
  try {
    assertNoLinks(path)
    writeFileSync(temporary, bytes, { mode: 0o600, flag: 'wx' })
    if (digestBytes(readFileSync(temporary)) !== digestBytes(bytes)) throw new Error('READBACK_FAILURE')
    fault('beforeCommit', { path: temporary })
    renameSync(temporary, path)
    published = true
    fault('readback', { path })
    const readback = readFileSync(path)
    if (digestBytes(readback) !== digestBytes(bytes)) throw new Error('READBACK_FAILURE')
    return digestBytes(readback)
  } catch (error) {
    if (published && previous) {
      writeFileSync(temporary, previous, { mode: 0o600 })
      renameSync(temporary, path)
    } else if (published) rmSync(path, { force: true })
    throw error
  } finally { rmSync(temporary, { force: true }) }
}

export function withStoreLock(root, operation) {
  const path = root + '/.writer-lock'
  assertNoLinks(path)
  try { mkdirSync(path) }
  catch (error) { if (error.code === 'EEXIST') throw new Error('STORE_BUSY'); throw error }
  try { return operation() } finally { rmSync(path, { recursive: true, force: true }) }
}

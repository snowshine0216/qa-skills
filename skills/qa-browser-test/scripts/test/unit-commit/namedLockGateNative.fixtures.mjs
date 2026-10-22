import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir, hostname } from 'node:os'
import { join } from 'node:path'
import { expect } from 'vitest'

export const options = { retryMs: 1, timeoutMs: 500 }
export const dead = { pid: 999_999_999, hostname: hostname(), token: 'dead-owner' }
export const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}
export const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export async function fixture(roots, initial) {
  const dir = await mkdtemp(join(tmpdir(), 'gate-native-'))
  roots.push(dir)
  const lock = join(dir, 'commit.lock')
  if (initial) await writeFile(`${lock}.reclaim`, JSON.stringify(initial))
  return { dir, lock, gate: `${lock}.reclaim` }
}
export async function cleanup(roots) {
  await Promise.all(roots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
}
export async function expectEmpty(dir) { expect(await readdir(dir)).toEqual([]) }
export function operations() {
  const state = { active: 0, maximum: 0, calls: [] }
  return { state, run: async (name, release) => {
    state.active += 1
    state.maximum = Math.max(state.maximum, state.active)
    state.calls.push(name)
    try { await release?.promise; return name } finally { state.active -= 1 }
  } }
}

// lib/strategy-test/tests/runStateStore.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  STATUSES,
  emptyCheckpoint,
  seedRunState,
  readRunState,
  writeRunState,
  updateCheckpoint,
  appendClosedStage,
  hashFile,
  hashString,
} from '../runStateStore.mjs'

describe('runStateStore', () => {
  let runDir
  beforeEach(async () => { runDir = await mkdtemp(join(tmpdir(), 'st-state-')) })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  it('seed writes active state with empty checkpoint', async () => {
    await seedRunState(runDir, { runId: 'abc' })
    const result = await readRunState(runDir)
    expect(result).toEqual({
      ok: true,
      state: { run_id: 'abc', status: STATUSES.ACTIVE, finalize_checkpoint: emptyCheckpoint() },
    })
  })

  it('reads RUN_NOT_ACTIVE when missing', async () => {
    const result = await readRunState(runDir)
    expect(result).toEqual({ ok: false, code: 'RUN_NOT_ACTIVE' })
  })

  it('reads RUN_STATE_CORRUPT on invalid JSON', async () => {
    await writeFile(join(runDir, 'run_state.json'), 'not json', 'utf8')
    const result = await readRunState(runDir)
    expect(result).toEqual({ ok: false, code: 'RUN_STATE_CORRUPT' })
  })

  it('updateCheckpoint is pure and returns new state', () => {
    const state = { run_id: 'a', status: 'active', finalize_checkpoint: emptyCheckpoint() }
    const next = updateCheckpoint(state, { applied_doc_files: ['x.md'] })
    expect(state.finalize_checkpoint.applied_doc_files).toEqual([])
    expect(next.finalize_checkpoint.applied_doc_files).toEqual(['x.md'])
  })

  it('appendClosedStage is set-semantic and pure', () => {
    const state = { run_id: 'a', status: 'active', finalize_checkpoint: emptyCheckpoint() }
    const after1 = appendClosedStage(state, 'strategy-test session')
    const after2 = appendClosedStage(after1, 'strategy-test session')
    expect(after2.finalize_checkpoint.closed_stages).toEqual(['strategy-test session'])
  })

  it('hashFile returns null when the file does not exist', async () => {
    expect(await hashFile(join(runDir, 'missing.md'))).toBeNull()
  })

  it('hashFile returns hex digest for existing file', async () => {
    const path = join(runDir, 'x.md')
    await writeFile(path, 'abc', 'utf8')
    const hash = await hashFile(path)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    // Known SHA-256 of "abc"
    expect(hash).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

import { hashString } from '../runStateStore.mjs'
it('hashString matches hashFile for the same content', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'st-hash-'))
  try {
    const path = join(dir, 'x.md')
    await writeFile(path, 'hello', 'utf8')
    expect(hashString('hello')).toBe(await hashFile(path))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

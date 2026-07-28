// Unit tests for pipeline/stageHandlerRun.mjs — the stage-handler invocation and
// its two exits, extracted from stageDispatch's main, plus the isSpawnSignal
// predicate that now lives beside spawnSignal rather than being re-spelled by
// each of its readers.

import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { debugErrorFields, runStageHandler } from '../../lib/pipeline/stageHandlerRun.mjs'
import { spawnSignal, isSpawnSignal } from '../../lib/pipeline/spawnSignal.mjs'

describe('isSpawnSignal', () => {
  it('recognises the signal spawnSignal builds', () => {
    expect(isSpawnSignal(spawnSignal('/tmp/m.json'))).toBe(true)
  })

  it('rejects an ordinary failure', () => {
    expect(isSpawnSignal(new Error('boom'))).toBe(false)
    expect(isSpawnSignal(Object.assign(new Error('x'), { type: 'OtherSignal' }))).toBe(false)
  })

  it('answers rather than throws for a stackless or absent throw value', () => {
    // A handler can throw a string or a null. Getting a TypeError here would
    // convert a real failure into a different, less informative one.
    expect(isSpawnSignal(null)).toBe(false)
    expect(isSpawnSignal(undefined)).toBe(false)
    expect(isSpawnSignal('spawn')).toBe(false)
  })
})

describe('debugErrorFields', () => {
  it('clips the stack to its first three frames, joined onto one line', () => {
    const err = new Error('boom')
    err.stack = 'Error: boom\n  at a\n  at b\n  at c\n  at d'
    expect(debugErrorFields('execution', err)).toEqual({
      stage: 'execution',
      message: 'boom',
      stack: 'Error: boom |   at a |   at b',
    })
  })

  it('never emits a newline, so the entry stays one row of the markdown log', () => {
    const err = new Error('boom')
    expect(debugErrorFields('review', err).stack).not.toContain('\n')
  })

  it('survives a stackless throw value', () => {
    expect(debugErrorFields('review', { message: 'no stack here' })).toEqual({
      stage: 'review',
      message: 'no stack here',
      stack: undefined,
    })
  })
})

describe('runStageHandler', () => {
  const dirs = []
  const makeRunDir = () => {
    const dir = mkdtempSync(join(tmpdir(), 'qbt-handler-run-'))
    dirs.push(dir)
    return dir
  }
  const cleanup = () => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) }

  it('logs a spawn handoff to stdout and writes no debug entry', async () => {
    const runDir = makeRunDir()
    const logged = []
    const originalLog = console.log
    console.log = (line) => logged.push(line)
    try {
      await runStageHandler(
        async () => { throw spawnSignal('/tmp/manifest.json') },
        { task: {} }, {}, { runDir, stage: 'object_creation' }
      )
    } finally {
      console.log = originalLog
    }
    expect(logged).toEqual(['SPAWN_MANIFEST: /tmp/manifest.json'])
    // A spawn is not a failure, so nothing may reach the run's debug log.
    expect(existsSync(join(runDir, 'debug.jsonl'))).toBe(false)
    cleanup()
  })

  it('records a real failure to the debug log and rethrows it', async () => {
    const runDir = makeRunDir()
    const originalDebug = process.env.DEBUG_MODE
    process.env.DEBUG_MODE = 'true'
    try {
      await expect(runStageHandler(
        async () => { throw new Error('handler exploded') },
        { task: {} }, {}, { runDir, stage: 'execution' }
      )).rejects.toThrow('handler exploded')
    } finally {
      if (originalDebug === undefined) delete process.env.DEBUG_MODE
      else process.env.DEBUG_MODE = originalDebug
    }

    const logged = readFileSync(join(runDir, 'debug.md'), 'utf8')
    expect(logged).toContain('handler exploded')
    expect(logged).toContain('execution')
    cleanup()
  })

  it('rethrows a real failure even when debug logging is off', async () => {
    // debugAppend is a no-op unless DEBUG_MODE=true. The rethrow is what actually
    // fails the run, and it must not depend on the logging having happened.
    const runDir = makeRunDir()
    const originalDebug = process.env.DEBUG_MODE
    delete process.env.DEBUG_MODE
    try {
      await expect(runStageHandler(
        async () => { throw new Error('quiet explosion') },
        { task: {} }, {}, { runDir, stage: 'execution' }
      )).rejects.toThrow('quiet explosion')
    } finally {
      if (originalDebug !== undefined) process.env.DEBUG_MODE = originalDebug
    }
    expect(existsSync(join(runDir, 'debug.md'))).toBe(false)
    cleanup()
  })
})

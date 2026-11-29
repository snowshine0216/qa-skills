// Collect progress wiring (plan D4): the snapshot file next to the ledger and `--verbose` stderr lines.
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { collectCommand } from '../../lib/collector/collect.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { makeRoot, withExampleRun } from '../readers/areview/fixtureRoot.mjs'

const readProgress = (paths) => JSON.parse(readFileSync(join(paths.dir, 'collect-progress.json'), 'utf8'))

describe('collect progress (real temp root)', () => {
  let main, paths

  beforeEach(() => {
    main = withExampleRun(makeRoot())
    paths = dataPaths(main)
  })
  afterEach(() => { rmSync(main, { recursive: true, force: true }) })

  it('leaves a done snapshot naming every source it read, in order, with seconds', async () => {
    await collectCommand(paths, ['--sources', 'areview,formal'])
    const progress = readProgress(paths)
    expect(progress).toMatchObject({ state: 'done', sources: ['areview', 'formal'], current: null })
    expect(progress.completed.map((s) => s.source)).toEqual(['areview', 'formal'])
    expect(progress.completed.every((s) => Number.isInteger(s.seconds))).toBe(true)
  })

  it('prints one stderr line per event with --verbose and none without', async () => {
    const quiet = []
    await collectCommand(paths, ['--sources', 'areview'], { writeProgress: (l) => quiet.push(l) })
    expect(quiet).toEqual([])
    const lines = []
    await collectCommand(paths, ['--sources', 'areview', '--verbose'], { writeProgress: (l) => lines.push(l) })
    expect(lines[0]).toMatch(/^\[collect \+\d+s\] 1\/1 areview\n$/)
    expect(lines.some((l) => / settle\n$/.test(l))).toBe(true)
    expect(lines.some((l) => / write\n$/.test(l))).toBe(true)
    expect(lines.at(-1)).toMatch(/^\[collect \+\d+s\] done · areview \d+s\n$/)
  })

  it('a refused concurrent collect does not overwrite the running snapshot', async () => {
    const { createProcessMutex } = await import('../../../../../lib/processMutex.mjs')
    let release
    const holding = createProcessMutex(paths.dir, 'collect').run(() => new Promise((resolve) => { release = resolve }))
    await new Promise((r) => setTimeout(r, 50))
    expect(await collectCommand(paths, ['--sources', 'areview'])).toMatchObject({ error: 'COLLECT_RUNNING' })
    expect(existsSync(join(paths.dir, 'collect-progress.json'))).toBe(false)
    release()
    await holding
  })
})

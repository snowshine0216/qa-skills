import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readNarrativeSidecar } from '../lib/narrativeSidecar.mjs'

const dirs = []

afterEach(() => {
  vi.restoreAllMocks()
  dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }))
})

function sidecar(contents) {
  const dir = mkdtempSync(join(tmpdir(), 'qa-artifact-map-narrative-'))
  dirs.push(dir)
  const path = join(dir, '.qa-artifact-map-narrative.json')
  writeFileSync(path, contents)
  return path
}

describe('readNarrativeSidecar', () => {
  it('returns absent without warning when the sidecar has not been written', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-artifact-map-narrative-'))
    dirs.push(dir)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await readNarrativeSidecar(join(dir, 'missing.json'), 'digest-a'))
      .toEqual({ present: false, narrative: null })
    expect(warn).not.toHaveBeenCalled()
  })

  it('warns and degrades malformed JSON to not-yet-produced', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const result = await readNarrativeSidecar(sidecar('{"truncated":'), 'digest-a')
    expect(result).toEqual({ present: false, narrative: null })
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/not parsable JSON/))
  })

  it('rejects a valid JSON document that is not a plain object', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await readNarrativeSidecar(sidecar('[]'), 'digest-a'))
      .toEqual({ present: false, narrative: null })
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/expected a plain object/))
  })

  it('rejects a narrative whose required fields have the wrong shape', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const path = sidecar(JSON.stringify({ input_digest: 'digest-a', root_cause_by_file: {} }))
    expect(await readNarrativeSidecar(path, 'digest-a'))
      .toEqual({ present: false, narrative: null })
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/required narrative fields/))
  })

  it('propagates non-parse I/O failures instead of redispatching forever', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-artifact-map-narrative-'))
    dirs.push(dir)
    await expect(readNarrativeSidecar(dir, 'digest-a')).rejects.toMatchObject({ code: 'EISDIR' })
  })

  it('rejects a well-formed narrative bound to a stale snapshot', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const path = sidecar(JSON.stringify({ input_digest: 'digest-old', root_cause_by_file: {} }))
    expect(await readNarrativeSidecar(path, 'digest-new'))
      .toEqual({ present: false, narrative: null })
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/stale narrative/))
  })

  it('accepts a plain object carrying the current snapshot digest', async () => {
    const narrative = {
      input_digest: 'digest-a',
      root_cause_by_file: {},
      cross_run_observations: [],
      retry_ceiling_flags: [],
    }
    const path = sidecar(JSON.stringify(narrative))
    expect(await readNarrativeSidecar(path, 'digest-a')).toEqual({ present: true, narrative })
  })
})

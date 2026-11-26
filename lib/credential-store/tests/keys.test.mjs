import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadDotenv } from '../../env.mjs'
import { BLOCK_END, BLOCK_START, credentialKey, hostOf, mergeEntries, parseBlock, renderBlock, withBlock } from '../keys.mjs'

describe('keys', () => {
  it('builds the key', () => {
    expect(credentialKey({ host: 'env-1.Example.com', user: 'a.b@x' })).toBe('AREVIEW_CRED_ENV_1_EXAMPLE_COM_A_B_X_PASS')
    expect(credentialKey({ host: 'h.com:8080', user: 'u' })).toBe('AREVIEW_CRED_H_COM_U_PASS')
    expect(hostOf('https://Env.example.com:8443/MicroStrategyLibrary/')).toBe('env.example.com')
    expect(hostOf('nope')).toBe('')
  })
  it('parses and renders the block', () => {
    const text = `A=1\n\n${renderBlock([{ key: 'K', value: 'v' }])}B=2\n`
    const p = parseBlock(text)
    expect(p).toEqual({ before: 'A=1\n\n', entries: [{ key: 'K', value: 'v' }], after: 'B=2\n', hasBlock: true })
    expect(text).toContain(BLOCK_START)
    expect(text).toContain(BLOCK_END)
    expect(parseBlock('A=1').hasBlock).toBe(false)
  })
  it('merges: added, rotated, unchanged', () => {
    const r = mergeEntries([{ key: 'A', value: '1' }, { key: 'B', value: '2' }], [{ key: 'A', value: '1' }, { key: 'B', value: '3' }, { key: 'C', value: '4' }])
    expect(r.changed).toEqual([{ key: 'B', action: 'rotated' }, { key: 'C', action: 'added' }])
    expect(r.entries.map((e) => e.value)).toEqual(['1', '3', '4'])
  })
  it('round-trips awkward values through lib/env.mjs', () => {
    const values = ['pa ss', 'a#b', 'q"uo\'te', 'x=y=z', '$HOME${X}', '"lead', 'trail"', 'mix #"=$ \'']
    const entries = values.map((value, i) => ({ key: `K${i}`, value }))
    const path = join(mkdtempSync(join(tmpdir(), 'cs-')), '.env')
    writeFileSync(path, withBlock('X=1\n', entries))
    const env = loadDotenv(path)
    values.forEach((v, i) => expect(env[`K${i}`]).toBe(v))
  })
})

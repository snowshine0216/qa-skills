import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addOverlayTokens } from '../../lib/overlay/registries.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const STARTER = JSON.parse(readFileSync(
  join(SKILL_DIR, 'config', 'delivery-surface-starter.json'),
  'utf8',
))

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-registries-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const readTokens = (outputRoot, name) =>
  JSON.parse(readFileSync(join(outputRoot, 'registries', name), 'utf8')).tokens

describe('addOverlayTokens', () => {
  it('ADDs Library-Prompt onto a starter-seeded delivery-surface registry', async () => {
    const outputRoot = tempRoot()
    const result = await addOverlayTokens({
      outputRoot,
      skillDir: SKILL_DIR,
      deliverySurface: ['Library-Prompt'],
    })
    expect(STARTER.tokens).not.toContain('Library-Prompt')
    expect(result.deliverySurface).toContain('Library-Prompt')
    expect(result.deliverySurface).toEqual([...STARTER.tokens, 'Library-Prompt'])
    expect(readTokens(outputRoot, 'delivery-surface.json')).toEqual(result.deliverySurface)
  })

  it('ADDs a capability token onto an empty living list', async () => {
    const outputRoot = tempRoot()
    const result = await addOverlayTokens({
      outputRoot,
      skillDir: SKILL_DIR,
      capability: ['export'],
    })
    expect(result.capability).toEqual(['export'])
    expect(readTokens(outputRoot, 'capability.json')).toEqual(['export'])
  })

  it('does not duplicate a token already in the living registry', async () => {
    const outputRoot = tempRoot()
    await addOverlayTokens({
      outputRoot,
      skillDir: SKILL_DIR,
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
    })
    const again = await addOverlayTokens({
      outputRoot,
      skillDir: SKILL_DIR,
      deliverySurface: ['Library-Prompt', 'Library-Report'],
      capability: ['export'],
    })
    expect(again.deliverySurface.filter((token) => token === 'Library-Prompt')).toHaveLength(1)
    expect(again.capability).toEqual(['export'])
  })
})

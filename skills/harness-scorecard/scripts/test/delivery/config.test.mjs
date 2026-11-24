import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseDeliveryConfig } from '../../lib/delivery/config.mjs'

const GOOD = {
  defaultReleases: ['26.12'],
  owners: ['5c6689ca27daf22edc5dc5be', '557058:f1aadaf6-0464-4c4b-918e-d2527198eb40'],
  mossLogin: 'svs-moss_mstr',
  mossLabel: 'defect-fix-by-mstr-agent-coding',
  githubOwners: ['mstr-kiai', 'mstr-modules'],
}

describe('parseDeliveryConfig', () => {
  it('accepts a well-formed config and freezes it', () => {
    const parsed = parseDeliveryConfig(GOOD)
    expect(parsed).toEqual({ ok: true, config: GOOD })
    expect(Object.isFrozen(parsed.config)).toBe(true)
  })

  it('names every bad field', () => {
    const parsed = parseDeliveryConfig({ ...GOOD, defaultReleases: ['x'], owners: [], mossLogin: 'a b', githubOwners: ['ok', 'b/ad'] })
    expect(parsed.ok).toBe(false)
    expect(parsed.errors.sort()).toEqual(['defaultReleases', 'githubOwners', 'mossLogin', 'owners'])
  })

  it('refuses something that is not an object', () => {
    expect(parseDeliveryConfig(null)).toEqual({ ok: false, errors: ['config'] })
  })

  it('the committed config is valid and lists 26.12', () => {
    const path = fileURLToPath(new URL('../../../config/feature-delivery.json', import.meta.url))
    const parsed = parseDeliveryConfig(JSON.parse(readFileSync(path, 'utf8')))
    expect(parsed.ok).toBe(true)
    expect(parsed.config.defaultReleases).toEqual(['26.12'])
    expect(parsed.config.owners).toHaveLength(13)
  })
})

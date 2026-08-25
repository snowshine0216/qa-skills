import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BIND_MAP_KEYS,
  BIND_MAP_SKELETON,
  validateBindMap,
} from '../../lib/bind/validateBindMap.mjs'

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'valid-bind-map.json')
const FIXTURE_TEXT = readFileSync(FIXTURE_PATH, 'utf8')

const HEX = Object.freeze({
  project: '0123456789ABCDEF0123456789ABCDEF',
  homeDashboard: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  homeReport: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  folderDocument: 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
  folderReport: 'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
})

const ROLE_KEYS = [
  'project',
  'homeDashboard',
  'homeReport',
  'folderDocument',
  'folderReport',
]

const validMap = () => ({
  project: { id: HEX.project, name: 'Automation Project' },
  homeDashboard: { id: HEX.homeDashboard, name: 'Home Dashboard' },
  homeReport: { id: HEX.homeReport, name: 'Home Report' },
  folderDocument: { id: HEX.folderDocument, name: 'Folder Document' },
  folderReport: { id: HEX.folderReport, name: 'Folder Report' },
  folderPath: ['Shared Reports'],
})

const failText = (result) => {
  expect(result.ok).toBe(false)
  expect(result.errors).toEqual(expect.arrayContaining([expect.any(String)]))
  expect(result.errors.length).toBeGreaterThan(0)
  expect(result).not.toHaveProperty('value')
  return result.errors.join('\n')
}

describe('BIND_MAP_KEYS and BIND_MAP_SKELETON', () => {
  it('lists the six required keys in canonical order', () => {
    expect([...BIND_MAP_KEYS]).toEqual([
      'project',
      'homeDashboard',
      'homeReport',
      'folderDocument',
      'folderReport',
      'folderPath',
    ])
  })

  it('exports an empty-string skeleton for halt_bind.md', () => {
    expect(Object.keys(BIND_MAP_SKELETON)).toEqual([...BIND_MAP_KEYS])
    for (const role of ROLE_KEYS) {
      expect(BIND_MAP_SKELETON[role]).toEqual({ id: '', name: '' })
    }
    expect(Array.isArray(BIND_MAP_SKELETON.folderPath)).toBe(true)
  })
})

describe('validateBindMap success', () => {
  it('accepts the valid-bind-map.json fixture as an object', () => {
    const result = validateBindMap(JSON.parse(FIXTURE_TEXT))
    expect(result).toEqual({ ok: true, value: validMap() })
  })

  it('accepts the valid-bind-map.json fixture as a JSON string', () => {
    const result = validateBindMap(FIXTURE_TEXT)
    expect(result).toEqual({ ok: true, value: validMap() })
  })

  it('stores role ids uppercase and preserves key order', () => {
    const input = validMap()
    for (const role of ROLE_KEYS) {
      input[role].id = input[role].id.toLowerCase()
    }
    const result = validateBindMap(input)
    expect(result.ok).toBe(true)
    expect(Object.keys(result.value)).toEqual([...BIND_MAP_KEYS])
    for (const role of ROLE_KEYS) {
      expect(result.value[role].id).toBe(HEX[role])
    }
  })

  it('trims role names and folderPath segments', () => {
    const input = validMap()
    input.project.name = '  Automation Project  '
    input.folderPath = ['  Shared Reports  ']
    const result = validateBindMap(input)
    expect(result.ok).toBe(true)
    expect(result.value.project.name).toBe('Automation Project')
    expect(result.value.folderPath).toEqual(['Shared Reports'])
  })

  it('allows the same id and name to fill two roles', () => {
    const input = validMap()
    input.folderDocument = { ...input.homeDashboard }
    const result = validateBindMap(input)
    expect(result.ok).toBe(true)
    expect(result.value.folderDocument).toEqual(result.value.homeDashboard)
  })

  it('does not mutate the input object', () => {
    const input = validMap()
    input.project.id = input.project.id.toLowerCase()
    const before = JSON.stringify(input)
    validateBindMap(input)
    expect(JSON.stringify(input)).toBe(before)
  })
})

describe('validateBindMap failures', () => {
  it('rejects a map missing homeReport', () => {
    const input = validMap()
    delete input.homeReport
    expect(failText(validateBindMap(input))).toMatch(/homeReport/)
  })

  it('rejects an extra top-level key extra', () => {
    const input = { ...validMap(), extra: 'nope' }
    expect(failText(validateBindMap(input))).toMatch(/extra/)
  })

  it('names a forbidden password key and does not echo its value', () => {
    const input = { ...validMap(), password: 'secret' }
    const text = failText(validateBindMap(input))
    expect(text).toMatch(/password/)
    expect(text).not.toMatch(/secret/)
  })

  it('names a forbidden username key', () => {
    const input = { ...validMap(), username: 'eligible' }
    expect(failText(validateBindMap(input))).toMatch(/username/)
  })

  it('names a forbidden token key', () => {
    const input = { ...validMap(), token: 'abc' }
    expect(failText(validateBindMap(input))).toMatch(/token/)
  })

  it('names a nested password key on a role and does not echo its value', () => {
    const input = validMap()
    input.homeDashboard = { ...input.homeDashboard, password: 'secret' }
    const text = failText(validateBindMap(input))
    expect(text).toMatch(/password/)
    expect(text).not.toMatch(/secret/)
  })

  it('rejects an id that is not 32 hex', () => {
    const input = validMap()
    input.homeReport.id = 'not-a-guid'
    expect(failText(validateBindMap(input))).toMatch(/32/i)
  })

  it('rejects an empty folderPath array', () => {
    const input = validMap()
    input.folderPath = []
    expect(failText(validateBindMap(input))).toMatch(/folderPath/)
  })

  it('rejects an empty role name', () => {
    const input = validMap()
    input.homeDashboard.name = '   '
    expect(failText(validateBindMap(input))).toMatch(/name/)
  })

  it('rejects type on a role', () => {
    const input = validMap()
    input.homeReport = { ...input.homeReport, type: 3 }
    expect(failText(validateBindMap(input))).toMatch(/type/)
  })

  it('rejects an array root', () => {
    expect(failText(validateBindMap([]))).toMatch(/object/i)
  })

  it('rejects a null root', () => {
    expect(failText(validateBindMap(null))).toMatch(/object/i)
  })

  it('rejects a number root', () => {
    expect(failText(validateBindMap(1))).toMatch(/object/i)
  })

  it('maps invalid JSON text to a bind-map is not valid JSON error', () => {
    expect(validateBindMap('{')).toEqual({
      ok: false,
      errors: ['bind-map is not valid JSON'],
    })
  })

  it('rejects a top-level env key', () => {
    const input = { ...validMap(), env: 'u6btx' }
    expect(failText(validateBindMap(input))).toMatch(/env/)
  })

  it('rejects an empty folderPath segment', () => {
    const input = validMap()
    input.folderPath = ['Shared Reports', '']
    expect(failText(validateBindMap(input))).toMatch(/folderPath/)
  })

  it('rejects a non-array folderPath', () => {
    const input = validMap()
    input.folderPath = 'Shared Reports'
    expect(failText(validateBindMap(input))).toMatch(/folderPath/)
  })

  it('rejects a non-string folderPath segment', () => {
    const input = validMap()
    input.folderPath = [1]
    expect(failText(validateBindMap(input))).toMatch(/folderPath/)
  })
})

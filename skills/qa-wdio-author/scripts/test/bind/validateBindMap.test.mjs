import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bindMapKeys, bindMapSkeleton } from '../../lib/bind/bindSkeleton.mjs'
import { validateBindMap } from '../../lib/bind/validateBindMap.mjs'
import { deriveBindRequirements } from '../../lib/bind/bindRequirements.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

const FIXTURE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'declared-bind-map.json',
)
const FIXTURE_TEXT = readFileSync(FIXTURE_PATH, 'utf8')

const TARGET_ID = '0123456789ABCDEF0123456789ABCDEF'

function proseRequirements() {
  return deriveBindRequirements(loadContractFixture('prose-shape')).requirements
}

function validMap() {
  return {
    targetFolder: { id: TARGET_ID, name: 'Target Folder' },
    folderPath: ['Shared Reports'],
  }
}

function failText(result) {
  expect(result.ok).toBe(false)
  expect(result.errors).toEqual(expect.arrayContaining([expect.any(String)]))
  expect(result.errors.length).toBeGreaterThan(0)
  expect(result).not.toHaveProperty('value')
  return result.errors.join('\n')
}

describe('bind skeleton for declared keys', () => {
  it('lists only prose-shape keys in declaration order', () => {
    const requirements = proseRequirements()
    expect(bindMapKeys(requirements)).toEqual(['targetFolder', 'folderPath'])
    expect(Object.keys(bindMapSkeleton(requirements))).toEqual(['targetFolder', 'folderPath'])
    expect(bindMapSkeleton(requirements).targetFolder).toEqual({ id: '', name: '' })
    expect(bindMapSkeleton(requirements).folderPath).toEqual([''])
  })
})

describe('validateBindMap success', () => {
  it('accepts the declared-bind-map.json fixture as an object', () => {
    const result = validateBindMap(JSON.parse(FIXTURE_TEXT), proseRequirements())
    expect(result).toEqual({ ok: true, value: validMap() })
  })

  it('accepts the declared-bind-map.json fixture as a JSON string', () => {
    const result = validateBindMap(FIXTURE_TEXT, proseRequirements())
    expect(result).toEqual({ ok: true, value: validMap() })
  })

  it('stores object_id_name ids uppercase and preserves declared key order', () => {
    const input = validMap()
    input.targetFolder.id = input.targetFolder.id.toLowerCase()
    const result = validateBindMap(input, proseRequirements())
    expect(result.ok).toBe(true)
    expect(Object.keys(result.value)).toEqual(['targetFolder', 'folderPath'])
    expect(result.value.targetFolder.id).toBe(TARGET_ID)
  })

  it('trims object names and string_array segments', () => {
    const input = validMap()
    input.targetFolder.name = '  Target Folder  '
    input.folderPath = ['  Shared Reports  ']
    const result = validateBindMap(input, proseRequirements())
    expect(result.ok).toBe(true)
    expect(result.value.targetFolder.name).toBe('Target Folder')
    expect(result.value.folderPath).toEqual(['Shared Reports'])
  })

  it('does not mutate the input object', () => {
    const input = validMap()
    input.targetFolder.id = input.targetFolder.id.toLowerCase()
    const before = JSON.stringify(input)
    validateBindMap(input, proseRequirements())
    expect(JSON.stringify(input)).toBe(before)
  })

  it('accepts an empty object when requirements are empty', () => {
    expect(validateBindMap({}, [])).toEqual({ ok: true, value: {} })
  })
})

describe('validateBindMap failures', () => {
  it('rejects a map missing a declared object_id_name key', () => {
    const input = validMap()
    delete input.targetFolder
    expect(failText(validateBindMap(input, proseRequirements()))).toMatch(/targetFolder/)
  })

  it('rejects an extra top-level key extra', () => {
    const input = { ...validMap(), extra: 'nope' }
    expect(failText(validateBindMap(input, proseRequirements()))).toMatch(/extra/)
  })

  it('rejects extra keys when requirements are empty', () => {
    expect(failText(validateBindMap({ extra: 'nope' }, []))).toMatch(/extra/)
  })

  it('names a forbidden password key and does not echo its value', () => {
    const input = { ...validMap(), password: 'secret' }
    const text = failText(validateBindMap(input, proseRequirements()))
    expect(text).toMatch(/password is forbidden/)
    expect(text).not.toMatch(/secret/)
  })

  it('names a forbidden username key', () => {
    const input = { ...validMap(), username: 'eligible' }
    expect(failText(validateBindMap(input, proseRequirements()))).toMatch(/username is forbidden/)
  })

  it('names a forbidden token key', () => {
    const input = { ...validMap(), token: 'abc' }
    expect(failText(validateBindMap(input, proseRequirements()))).toMatch(/token is forbidden/)
  })

  it('names a nested password key and does not echo its value', () => {
    const input = validMap()
    input.targetFolder = { ...input.targetFolder, password: 'secret' }
    const text = failText(validateBindMap(input, proseRequirements()))
    expect(text).toMatch(/password is forbidden/)
    expect(text).not.toMatch(/secret/)
  })

  it('rejects an id that is not 32 hex', () => {
    const input = validMap()
    input.targetFolder.id = 'not-a-guid'
    expect(failText(validateBindMap(input, proseRequirements()))).toMatch(/32/i)
  })

  it('rejects an empty string_array', () => {
    const input = validMap()
    input.folderPath = []
    expect(failText(validateBindMap(input, proseRequirements()))).toMatch(/folderPath/)
  })

  it('rejects an empty object name', () => {
    const input = validMap()
    input.targetFolder.name = '   '
    expect(failText(validateBindMap(input, proseRequirements()))).toMatch(/name/)
  })

  it('rejects type on an object_id_name value', () => {
    const input = validMap()
    input.targetFolder = { ...input.targetFolder, type: 3 }
    expect(failText(validateBindMap(input, proseRequirements()))).toMatch(/type/)
  })

  it('rejects an array root', () => {
    expect(failText(validateBindMap([], proseRequirements()))).toMatch(/object/i)
  })

  it('rejects a null root', () => {
    expect(failText(validateBindMap(null, proseRequirements()))).toMatch(/object/i)
  })

  it('rejects a number root', () => {
    expect(failText(validateBindMap(1, proseRequirements()))).toMatch(/object/i)
  })

  it('maps invalid JSON text to a bind-map is not valid JSON error', () => {
    expect(validateBindMap('{', proseRequirements())).toEqual({
      ok: false,
      errors: ['bind-map is not valid JSON'],
    })
  })

  it('rejects a top-level env key', () => {
    const input = { ...validMap(), env: 'u6btx' }
    expect(failText(validateBindMap(input, proseRequirements()))).toMatch(/env/)
  })

  it('rejects an empty string_array segment', () => {
    const input = validMap()
    input.folderPath = ['Shared Reports', '']
    expect(failText(validateBindMap(input, proseRequirements()))).toMatch(/folderPath/)
  })

  it('rejects a non-array string_array value', () => {
    const input = validMap()
    input.folderPath = 'Shared Reports'
    expect(failText(validateBindMap(input, proseRequirements()))).toMatch(/folderPath/)
  })

  it('rejects a non-string string_array segment', () => {
    const input = validMap()
    input.folderPath = [1]
    expect(failText(validateBindMap(input, proseRequirements()))).toMatch(/folderPath/)
  })
})

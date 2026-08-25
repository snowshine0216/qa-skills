import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderObjectsJs } from '../../lib/author/renderObjectsJs.mjs'

const FIXTURE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'bind',
  'fixtures',
  'valid-bind-map.json',
)
const FIXTURE_TEXT = readFileSync(FIXTURE_PATH, 'utf8')
const FIXTURE_MAP = JSON.parse(FIXTURE_TEXT)

const HEX = Object.freeze({
  project: '0123456789ABCDEF0123456789ABCDEF',
  homeDashboard: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  homeReport: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  folderDocument: 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
  folderReport: 'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
})

const ROLE_KEYS = Object.freeze([
  'project',
  'homeDashboard',
  'homeReport',
  'folderDocument',
  'folderReport',
])

const EXPECTED_SOURCE = [
  'export const project = {',
  `  id: '${HEX.project}',`,
  "  name: 'Automation Project',",
  '};',
  '',
  'export const homeDashboard = {',
  `  id: '${HEX.homeDashboard}',`,
  "  name: 'Home Dashboard',",
  '  project,',
  '  type: 55,',
  '};',
  '',
  'export const homeReport = {',
  `  id: '${HEX.homeReport}',`,
  "  name: 'Home Report',",
  '  project,',
  '  type: 3,',
  '};',
  '',
  'export const folderDocument = {',
  `  id: '${HEX.folderDocument}',`,
  "  name: 'Folder Document',",
  '  project,',
  '  type: 55,',
  '};',
  '',
  'export const folderReport = {',
  `  id: '${HEX.folderReport}',`,
  "  name: 'Folder Report',",
  '  project,',
  '  type: 3,',
  '};',
  '',
  "export const folderPath = ['Shared Reports'];",
  '',
].join('\n')

const importSource = (source) =>
  import(`data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`)

const validMap = () => structuredClone(FIXTURE_MAP)

const collectKeys = (value, keys = []) => {
  if (Array.isArray(value)) {
    value.forEach((item) => collectKeys(item, keys))
    return keys
  }
  if (value === null || typeof value !== 'object') return keys
  for (const key of Object.keys(value)) {
    keys.push(key)
    collectKeys(value[key], keys)
  }
  return keys
}

describe('renderObjectsJs fixture bind-map', () => {
  it('starts from a bind-map that has no type field', () => {
    expect(collectKeys(FIXTURE_MAP)).toEqual([
      'project',
      'id',
      'name',
      'homeDashboard',
      'id',
      'name',
      'homeReport',
      'id',
      'name',
      'folderDocument',
      'id',
      'name',
      'folderReport',
      'id',
      'name',
      'folderPath',
    ])
    expect(collectKeys(FIXTURE_MAP)).not.toContain('type')
  })
})

describe('renderObjectsJs source', () => {
  it('emits readable ESM with baked types and uppercase fixture ids', () => {
    expect(renderObjectsJs(validMap())).toBe(EXPECTED_SOURCE)
  })

  it('does not contain password, username, or token', () => {
    const source = renderObjectsJs(validMap())
    expect(source).not.toMatch(/\bpassword\b/)
    expect(source).not.toMatch(/\busername\b/)
    expect(source).not.toMatch(/\btoken\b/)
  })

  it('bakes type from the role even if the bind-map object carries one', () => {
    const input = validMap()
    input.homeDashboard.type = 99
    const source = renderObjectsJs(input)
    expect(source).toContain('type: 55')
    expect(source).not.toContain('type: 99')
  })

  it('emits uppercase ids when the input ids are lowercase', () => {
    const input = validMap()
    for (const role of ROLE_KEYS) {
      input[role].id = input[role].id.toLowerCase()
    }
    const source = renderObjectsJs(input)
    for (const id of Object.values(HEX)) {
      expect(source).toContain(`id: '${id}'`)
    }
  })
})

describe('renderObjectsJs evaluated module', () => {
  it('exports typed objects sharing the project identifier', async () => {
    const mod = await importSource(renderObjectsJs(validMap()))
    expect(mod.homeDashboard.type).toBe(55)
    expect(mod.folderDocument.type).toBe(55)
    expect(mod.homeReport.type).toBe(3)
    expect(mod.folderReport.type).toBe(3)
    expect(mod.project.id).toBe(HEX.project)
    expect(mod.homeDashboard.id).toBe(HEX.homeDashboard)
    expect(mod.homeReport.id).toBe(HEX.homeReport)
    expect(mod.folderDocument.id).toBe(HEX.folderDocument)
    expect(mod.folderReport.id).toBe(HEX.folderReport)
    expect(mod.folderPath).toEqual(['Shared Reports'])
    expect(mod.homeDashboard.project).toBe(mod.project)
    expect(mod.homeReport.project).toBe(mod.project)
    expect(mod.folderDocument.project).toBe(mod.project)
    expect(mod.folderReport.project).toBe(mod.project)
  })
})

describe('renderObjectsJs immutability', () => {
  it('does not mutate the input bind-map', () => {
    const input = validMap()
    const before = JSON.stringify(input)
    renderObjectsJs(input)
    expect(JSON.stringify(input)).toBe(before)
  })

  it('does not change a previously returned string when the input is mutated later', () => {
    const input = validMap()
    const first = renderObjectsJs(input)
    input.homeDashboard.id = 'EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE'
    input.homeDashboard.name = 'mutated'
    input.folderPath.push('Other')
    expect(first).toBe(EXPECTED_SOURCE)
    expect(first).not.toContain('mutated')
    expect(first).not.toContain('EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE')
  })
})

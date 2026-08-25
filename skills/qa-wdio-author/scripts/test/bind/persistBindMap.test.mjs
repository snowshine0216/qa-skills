import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { persistBindMap } from '../../lib/bind/persistBindMap.mjs'
import { validateBindMap } from '../../lib/bind/validateBindMap.mjs'

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'valid-bind-map.json')
const FIXTURE_BYTES = readFileSync(FIXTURE_PATH)
const FIXTURE_TEXT = FIXTURE_BYTES.toString('utf8')

const HEX = Object.freeze({
  project: '0123456789ABCDEF0123456789ABCDEF',
  homeDashboard: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  homeReport: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  folderDocument: 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
  folderReport: 'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
})

const lowercaseMap = () => ({
  project: { id: HEX.project.toLowerCase(), name: 'Automation Project' },
  homeDashboard: { id: HEX.homeDashboard.toLowerCase(), name: 'Home Dashboard' },
  homeReport: { id: HEX.homeReport.toLowerCase(), name: 'Home Report' },
  folderDocument: { id: HEX.folderDocument.toLowerCase(), name: 'Folder Document' },
  folderReport: { id: HEX.folderReport.toLowerCase(), name: 'Folder Report' },
  folderPath: ['Shared Reports'],
})

describe('persistBindMap', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-persist-bind-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  const dest = () => join(runDir, 'bind_map.json')

  it('copies original UTF-8 bytes when source ids are already uppercase', async () => {
    const result = await persistBindMap({
      runDir,
      sourcePath: FIXTURE_PATH,
      sourceText: FIXTURE_TEXT,
    })
    expect(result.ok).toBe(true)
    expect(readFileSync(dest())).toEqual(FIXTURE_BYTES)
    expect(validateBindMap(readFileSync(dest(), 'utf8')).value.project.id).toBe(HEX.project)
  })

  it('writes canonical uppercase JSON when source ids are lowercase', async () => {
    const sourcePath = join(runDir, 'lowercase.json')
    const sourceText = `${JSON.stringify(lowercaseMap(), null, 2)}\n`
    writeFileSync(sourcePath, sourceText)
    const result = await persistBindMap({ runDir, sourcePath, sourceText })
    expect(result.ok).toBe(true)
    const stored = readFileSync(dest(), 'utf8')
    expect(stored).not.toBe(sourceText)
    const parsed = JSON.parse(stored)
    expect(parsed.project.id).toBe(HEX.project)
    expect(parsed.homeDashboard.id).toBe(HEX.homeDashboard)
    expect(parsed.folderReport.id).toBe(HEX.folderReport)
    expect(result.value.project.id).toBe(HEX.project)
  })

  it('does not write when the map is invalid JSON', async () => {
    const result = await persistBindMap({
      runDir,
      sourcePath: join(runDir, 'bad.json'),
      sourceText: '{',
    })
    expect(result.ok).toBe(false)
    expect(result.errors).toEqual(['bind-map is not valid JSON'])
    expect(existsSync(dest())).toBe(false)
  })

  it('does not write a password-key map and does not echo the secret', async () => {
    const sourceText = JSON.stringify({
      ...JSON.parse(FIXTURE_TEXT),
      password: 'super-secret-xyz',
    })
    const result = await persistBindMap({
      runDir,
      sourcePath: join(runDir, 'secret.json'),
      sourceText,
    })
    expect(result.ok).toBe(false)
    expect(existsSync(dest())).toBe(false)
    expect(JSON.stringify(result)).not.toContain('super-secret-xyz')
  })

  it('does not write a map with an extra key', async () => {
    const sourceText = JSON.stringify({
      ...JSON.parse(FIXTURE_TEXT),
      extra: 'nope',
    })
    const result = await persistBindMap({ runDir, sourceText })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/extra/)
    expect(existsSync(dest())).toBe(false)
  })

  it('does not write when the source file is unreadable', async () => {
    const result = await persistBindMap({
      runDir,
      sourcePath: join(runDir, 'missing.json'),
    })
    expect(result.ok).toBe(false)
    expect(existsSync(dest())).toBe(false)
  })
})

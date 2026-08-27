import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { persistBindMap } from '../../lib/bind/persistBindMap.mjs'
import { validateBindMap } from '../../lib/bind/validateBindMap.mjs'
import { deriveBindRequirements } from '../../lib/bind/bindRequirements.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

const FIXTURE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'declared-bind-map.json',
)
const FIXTURE_BYTES = readFileSync(FIXTURE_PATH)
const FIXTURE_TEXT = FIXTURE_BYTES.toString('utf8')
const TARGET_ID = '0123456789ABCDEF0123456789ABCDEF'

function proseRequirements() {
  return deriveBindRequirements(loadContractFixture('prose-shape')).requirements
}

function lowercaseMap() {
  return {
    targetFolder: { id: TARGET_ID.toLowerCase(), name: 'Target Folder' },
    folderPath: ['Shared Reports'],
  }
}

describe('persistBindMap', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-persist-bind-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  const dest = () => join(runDir, 'bind_map.json')

  it('copies original UTF-8 bytes when object_id_name ids are already uppercase', async () => {
    const result = await persistBindMap({
      runDir,
      sourcePath: FIXTURE_PATH,
      sourceText: FIXTURE_TEXT,
      requirements: proseRequirements(),
    })
    expect(result.ok).toBe(true)
    expect(readFileSync(dest())).toEqual(FIXTURE_BYTES)
    expect(validateBindMap(readFileSync(dest(), 'utf8'), proseRequirements()).value.targetFolder.id)
      .toBe(TARGET_ID)
  })

  it('writes canonical uppercase JSON when an object_id_name id is lowercase', async () => {
    const sourcePath = join(runDir, 'lowercase.json')
    const sourceText = `${JSON.stringify(lowercaseMap(), null, 2)}\n`
    writeFileSync(sourcePath, sourceText)
    const result = await persistBindMap({
      runDir,
      sourcePath,
      sourceText,
      requirements: proseRequirements(),
    })
    expect(result.ok).toBe(true)
    const stored = readFileSync(dest(), 'utf8')
    expect(stored).not.toBe(sourceText)
    expect(JSON.parse(stored).targetFolder.id).toBe(TARGET_ID)
    expect(result.value.targetFolder.id).toBe(TARGET_ID)
  })

  it('does not write when the map is invalid JSON', async () => {
    const result = await persistBindMap({
      runDir,
      sourcePath: join(runDir, 'bad.json'),
      sourceText: '{',
      requirements: proseRequirements(),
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
      requirements: proseRequirements(),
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
    const result = await persistBindMap({
      runDir,
      sourceText,
      requirements: proseRequirements(),
    })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/extra/)
    expect(existsSync(dest())).toBe(false)
  })

  it('does not write when the source file is unreadable', async () => {
    const result = await persistBindMap({
      runDir,
      sourcePath: join(runDir, 'missing.json'),
      requirements: proseRequirements(),
    })
    expect(result.ok).toBe(false)
    expect(existsSync(dest())).toBe(false)
  })
})

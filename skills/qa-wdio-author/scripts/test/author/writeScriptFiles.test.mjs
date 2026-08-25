import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  WDIO_CONFIG_XML,
  WDIO_OBJECTS_JS,
  WDIO_USERS_JS,
} from '../../lib/author/paths.mjs'
import { ensureWorktree } from '../../lib/author/ensureWorktree.mjs'
import { writeScriptFiles } from '../../lib/author/writeScriptFiles.mjs'
import { createGitOrigin } from './fixtures/gitOrigin.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const LIVE_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'
const BIND_FIXTURE = join(HERE, '..', 'bind', 'fixtures', 'valid-bind-map.json')
const PLAN_EVIDENCE = join(
  HERE,
  '../../../../../docs/evidence/qa-wdio-author/s3/automation_plan.md',
)
const WRITE_SRC = readFileSync(join(HERE, '../../lib/author/writeScriptFiles.mjs'), 'utf8')

const HEX = Object.freeze({
  project: '0123456789ABCDEF0123456789ABCDEF',
  homeDashboard: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  homeReport: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  folderDocument: 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
  folderReport: 'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
})

const TC_IDS = Object.freeze([
  'BCED-5250_01',
  'BCED-5250_02',
  'BCED-5250_03',
  'BCED-5250_04',
  'BCED-5250_05',
])

const envFor = (fixture) => Object.freeze({
  WEB_DOSSIER_ROOT: fixture.originRoot,
  QA_WDIO_WORKTREE: fixture.worktreePath,
})

const readUnder = (worktreePath, relative) =>
  readFileSync(join(worktreePath, relative), 'utf8')

describe('writeScriptFiles', () => {
  let fixture
  let runDir

  beforeEach(() => {
    fixture = createGitOrigin()
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-author-run-'))
    copyFileSync(PLAN_EVIDENCE, join(runDir, 'automation_plan.md'))
    copyFileSync(BIND_FIXTURE, join(runDir, 'bind_map.json'))
  })

  afterEach(() => {
    rmSync(fixture.sandbox, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  it('writes XML, objects.js, and users.js from the run-dir copies', async () => {
    const { worktreePath } = ensureWorktree({ env: envFor(fixture) })
    const result = await writeScriptFiles({
      worktreePath,
      runDir,
      ineligibleUser: { username: 'hidden' },
    })

    const xmlPath = join(worktreePath, WDIO_CONFIG_XML)
    const objectsPath = join(worktreePath, WDIO_OBJECTS_JS)
    const usersPath = join(worktreePath, WDIO_USERS_JS)
    expect(result.written).toEqual([xmlPath, objectsPath, usersPath])
    expect(result.written.every(isAbsolute)).toBe(true)

    const xml = readUnder(worktreePath, WDIO_CONFIG_XML)
    expect(xml.match(/<TestSuite /g)).toHaveLength(2)
    for (const id of TC_IDS) {
      expect(xml).toContain(`<TC>${id}</TC>`)
    }
    expect(xml).not.toContain('[BCED-5250_')

    const objects = readUnder(worktreePath, WDIO_OBJECTS_JS)
    expect(objects).toMatch(/export const homeDashboard = \{[\s\S]*type: 55/)
    for (const id of Object.values(HEX)) {
      expect(objects).toContain(`id: '${id}'`)
    }

    const users = readUnder(worktreePath, WDIO_USERS_JS)
    expect(users).toBe([
      'export const ineligibleUser = {',
      "  username: 'hidden',",
      '};',
      '',
    ].join('\n'))
    expect(users).not.toMatch(/\bpassword\b/)
    expect(objects).not.toMatch(/\bpassword\b/)
    expect(xml).not.toMatch(/\bpassword\b/)
  })

  it('A5: re-writes from runDir/bind_map.json, not a mutated operator file', async () => {
    const { worktreePath } = ensureWorktree({ env: envFor(fixture) })
    const operatorPath = join(fixture.sandbox, 'operator-bind-map.json')
    copyFileSync(BIND_FIXTURE, operatorPath)

    await writeScriptFiles({
      worktreePath,
      runDir,
      ineligibleUser: { username: 'hidden' },
    })

    const mutated = JSON.parse(readFileSync(operatorPath, 'utf8'))
    mutated.homeDashboard.id = 'EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE'
    mutated.homeDashboard.name = 'MUTATED-OPERATOR'
    writeFileSync(operatorPath, `${JSON.stringify(mutated, null, 2)}\n`)

    const second = await writeScriptFiles({
      worktreePath,
      runDir,
      ineligibleUser: { username: 'hidden' },
    })

    const objects = readUnder(worktreePath, WDIO_OBJECTS_JS)
    expect(objects).toContain(`id: '${HEX.homeDashboard}'`)
    expect(objects).toContain("name: 'Home Dashboard'")
    expect(objects).toContain('type: 55')
    expect(objects).not.toContain('MUTATED-OPERATOR')
    expect(objects).not.toContain('EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE')
    expect(second.written).toContain(join(worktreePath, WDIO_OBJECTS_JS))
    expect(operatorPath).not.toBe(join(runDir, 'bind_map.json'))
  })

  it('never touches the live Documents web-dossier checkout', async () => {
    expect(fixture.originRoot).not.toBe(LIVE_WEB_DOSSIER)
    expect(fixture.worktreePath.startsWith(LIVE_WEB_DOSSIER)).toBe(false)
    expect(WRITE_SRC).not.toContain(LIVE_WEB_DOSSIER)

    const { worktreePath } = ensureWorktree({ env: envFor(fixture) })
    const result = await writeScriptFiles({
      worktreePath,
      runDir,
      ineligibleUser: { username: 'hidden' },
    })
    expect(result.written.every((path) => !path.startsWith(LIVE_WEB_DOSSIER))).toBe(true)
    expect(worktreePath.startsWith(LIVE_WEB_DOSSIER)).toBe(false)
  })
})

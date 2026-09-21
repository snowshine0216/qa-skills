import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { cloneJson, loadContractFixture } from '../contract/loadFixture.mjs'
import { bindMapDest } from '../../lib/bind/confirmBind.mjs'
import { applyAuthorHelpers } from '../../lib/author/applyAuthorHelpers.mjs'
import { writeBindingModule } from '../../lib/author/writeBindingModule.mjs'
import { contractPath } from '../../lib/contract/paths.mjs'
import { createGitOrigin } from './fixtures/gitOrigin.mjs'
import {
  LIVE_WEB_DOSSIER,
  envFor,
  listWdioFiles,
  makeAuthorRun,
} from './fixtures/authorHarness.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const DECLARED_BIND_MAP = join(HERE, '..', 'bind', 'fixtures', 'declared-bind-map.json')
const BINDING_JS = 'tests/wdio/specs/regression/filters/objects.js'
const USERS_JS = 'tests/wdio/specs/regression/filters/users.js'
const FILTER_PANEL_JS = 'tests/wdio/pageObjects/report/ReportFilterPanel.js'
const SAVE_AS_EDITOR_JS = 'tests/wdio/pageObjects/report/SaveAsEditor.js'
const FEATURE = 'FEAT-SYN'
const RUN_ID = '20260826T000000Z-author-bind'

function proseContract() {
  return cloneJson(loadContractFixture('prose-shape'))
}

function emptyBindContract() {
  return cloneJson(loadContractFixture('synthetic-release'))
}

describe('writeBindingModule', () => {
  let worktreePath
  let runDir

  beforeEach(() => {
    const root = mkdtempSync(join(tmpdir(), 'qa-wdio-binding-'))
    worktreePath = join(root, 'wt')
    runDir = join(root, 'run')
    mkdirSync(worktreePath)
    mkdirSync(runDir)
  })

  afterEach(() => {
    rmSync(dirname(worktreePath), { recursive: true, force: true })
  })

  it('writes objects.js from bind_map.json', async () => {
    writeFileSync(bindMapDest(runDir), readFileSync(DECLARED_BIND_MAP))
    const result = await writeBindingModule({
      worktreePath,
      runDir,
      contract: proseContract(),
    })
    expect(result).toMatchObject({ written: true, errors: [] })
    expect(result.path).toBe(join(worktreePath, BINDING_JS))
    const text = readFileSync(result.path, 'utf8')
    expect(text).toContain('0123456789ABCDEF0123456789ABCDEF')
    expect(text).toContain('Shared Reports')
    expect(text).toContain('export const targetFolder')
    expect(text).toContain('export const folderPath')
    expect(existsSync(join(worktreePath, USERS_JS))).toBe(false)
  })

  it('writes only binding data when page-object changes are declared', async () => {
    writeFileSync(bindMapDest(runDir), readFileSync(DECLARED_BIND_MAP))
    const contract = proseContract()
    contract.declared_changes.push(
      { path: FILTER_PANEL_JS, action: 'modify' },
      { path: SAVE_AS_EDITOR_JS, action: 'modify' },
    )
    const pageObjects = [FILTER_PANEL_JS, SAVE_AS_EDITOR_JS]
    const original = 'export const sentinel = "page object";\n'
    for (const path of pageObjects) {
      mkdirSync(dirname(join(worktreePath, path)), { recursive: true })
      writeFileSync(join(worktreePath, path), original)
    }

    const result = await writeBindingModule({ worktreePath, runDir, contract })

    expect(result).toMatchObject({ written: true, path: join(worktreePath, BINDING_JS), errors: [] })
    expect(readFileSync(result.path, 'utf8')).toContain('export const targetFolder')
    for (const path of pageObjects) {
      expect(readFileSync(join(worktreePath, path), 'utf8')).toBe(original)
    }
  })

  it('never treats a page-object file as a binding destination', async () => {
    writeFileSync(bindMapDest(runDir), readFileSync(DECLARED_BIND_MAP))
    const contract = proseContract()
    contract.declared_changes = contract.declared_changes.map((row) => (
      row.path === BINDING_JS ? { ...row, path: FILTER_PANEL_JS, action: 'modify' } : row
    ))
    const destination = join(worktreePath, FILTER_PANEL_JS)
    const original = 'export const sentinel = "page object";\n'
    mkdirSync(dirname(destination), { recursive: true })
    writeFileSync(destination, original)

    const result = await writeBindingModule({ worktreePath, runDir, contract })

    expect(result.written).toBe(false)
    expect(result.path).toBeNull()
    expect(result.errors).not.toEqual([])
    expect(readFileSync(destination, 'utf8')).toBe(original)
  })

  it('no-ops on empty binding_requirements', async () => {
    const result = await writeBindingModule({
      worktreePath,
      runDir,
      contract: emptyBindContract(),
    })
    expect(result).toEqual({ written: false, path: null, errors: [] })
    expect(existsSync(join(worktreePath, BINDING_JS))).toBe(false)
  })

  it('refuses a missing bind_map.json and does not write empty ids', async () => {
    const result = await writeBindingModule({
      worktreePath,
      runDir,
      contract: proseContract(),
    })
    expect(result.written).toBe(false)
    expect(result.path).toBeNull()
    expect(result.errors.length).toBeGreaterThan(0)
    expect(existsSync(join(worktreePath, BINDING_JS))).toBe(false)
  })

  it('refuses a missing declared binding path', async () => {
    writeFileSync(bindMapDest(runDir), readFileSync(DECLARED_BIND_MAP))
    const contract = proseContract()
    contract.declared_changes = contract.declared_changes.filter((row) => row.path !== BINDING_JS)
    const result = await writeBindingModule({ worktreePath, runDir, contract })
    expect(result.written).toBe(false)
    expect(result.path).toBeNull()
    expect(result.errors.some((error) => (
      error.includes('binding_requirements') && error.includes('declared_changes')
    ))).toBe(true)
    expect(existsSync(join(worktreePath, BINDING_JS))).toBe(false)
  })

  it('refuses an empty bind map object without writing placeholder ids', async () => {
    await writeJsonAtomic(bindMapDest(runDir), {})
    const result = await writeBindingModule({
      worktreePath,
      runDir,
      contract: proseContract(),
    })
    expect(result.written).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
    expect(existsSync(join(worktreePath, BINDING_JS))).toBe(false)
  })

  it('refuses empty object ids, names, or folder-path arrays', async () => {
    const cases = [
      {
        targetFolder: { id: '', name: 'Target Folder' },
        folderPath: ['Shared Reports'],
      },
      {
        targetFolder: { id: '0123456789ABCDEF0123456789ABCDEF', name: '' },
        folderPath: ['Shared Reports'],
      },
      {
        targetFolder: { id: '0123456789ABCDEF0123456789ABCDEF', name: 'Target Folder' },
        folderPath: [],
      },
    ]
    for (const value of cases) {
      await writeJsonAtomic(bindMapDest(runDir), value)
      const result = await writeBindingModule({
        worktreePath,
        runDir,
        contract: proseContract(),
      })
      expect(result.written, JSON.stringify(value)).toBe(false)
      expect(result.errors.length, JSON.stringify(value)).toBeGreaterThan(0)
      expect(existsSync(join(worktreePath, BINDING_JS))).toBe(false)
    }
  })
})

describe('applyAuthorHelpers with prose-shape bind map', () => {
  let worktreePath
  let runDir

  beforeEach(() => {
    const root = mkdtempSync(join(tmpdir(), 'qa-wdio-helpers-bind-'))
    worktreePath = join(root, 'wt')
    runDir = join(root, 'run')
    mkdirSync(worktreePath)
    mkdirSync(runDir)
  })

  afterEach(() => {
    rmSync(dirname(worktreePath), { recursive: true, force: true })
  })

  it('writes declared objects.js with uppercase id and folder path, not users.js', async () => {
    writeFileSync(bindMapDest(runDir), readFileSync(DECLARED_BIND_MAP))
    const contract = proseContract()
    const helpers = await applyAuthorHelpers({ worktreePath, runDir, contract })
    expect(helpers.binding).toMatchObject({ written: true, errors: [] })
    const text = readFileSync(join(worktreePath, BINDING_JS), 'utf8')
    expect(text).toContain('0123456789ABCDEF0123456789ABCDEF')
    expect(text).toContain('["Shared Reports"]')
    expect(existsSync(join(worktreePath, USERS_JS))).toBe(false)
    expect(listWdioFiles(worktreePath).some((path) => path.endsWith('users.js'))).toBe(false)
  })
})

describe('driveAuthor fails closed on binding helper errors', () => {
  let fixture
  let runDir

  beforeEach(() => {
    fixture = createGitOrigin()
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-author-bind-fail-'))
  })

  afterEach(() => {
    rmSync(fixture.sandbox, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  it('does not spawn when bind_map.json is missing', async () => {
    const contract = proseContract()
    await writeJsonAtomic(contractPath(runDir), contract)
    const result = await makeAuthorRun({
      fixture, runDir, feature: FEATURE, runId: RUN_ID,
    }).drive()
    expect(result.spawn).toBeUndefined()
    expect(result.fail).toBeDefined()
    expect(result.fail.stderr.length).toBeGreaterThan(0)
    expect(result.task.stages.author.status).not.toBe('completed')
    expect(existsSync(join(fixture.worktreePath, BINDING_JS))).toBe(false)
    expect(fixture.originRoot.startsWith(`${LIVE_WEB_DOSSIER}/`)).toBe(false)
    expect(envFor(fixture).WEB_DOSSIER_ROOT).not.toBe(LIVE_WEB_DOSSIER)
  })
})

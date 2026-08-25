import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  WDIO_API_OBJECT_DESCRIPTION,
  WDIO_INFO_WINDOW,
  WDIO_LIST_VIEW,
  WDIO_OBJECTS_JS,
  WDIO_SPEC_ELIGIBLE,
  WDIO_SPEC_PRIVILEGE,
  WDIO_USERS_JS,
} from '../../lib/author/paths.mjs'
import { fillImplementerTask } from '../../lib/author/fillImplementerTask.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(HERE, '..', '..', '..')
const TEMPLATE_PATH = join(SKILL_ROOT, 'references', 'implementer-task.md')
const LIVE_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'

const PLACEHOLDERS = Object.freeze([
  '{{WORKTREE}}',
  '{{SPEC_ELIGIBLE}}',
  '{{SPEC_PRIVILEGE}}',
  '{{OBJECTS_JS}}',
  '{{USERS_JS}}',
  '{{API_OBJECT_DESCRIPTION}}',
  '{{INFO_WINDOW}}',
  '{{LIST_VIEW}}',
])

const LOCATORS = Object.freeze([
  '.mstrd-RecommendationsContainer-main',
  '.mstrd-InfoPanelSidebarContainer-content',
  '#dossierDescription',
  '.mstrd-RecommendationsMainInfo-description',
  '[data-feature-id="library-item-info-edit-description"]',
  '.mstrd-RecommendationsMainInfo-descriptionInput',
  '[data-feature-id="library-item-info-rename"]',
  '.mstrd-RecommendationsMainInfo-nameInput',
])

const BIND_FIXTURE_IDS = Object.freeze([
  '0123456789ABCDEF0123456789ABCDEF',
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
  'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
])

const FILLED_CONTRACTS = Object.freeze([
  'objectDescription.js',
  'switchUser',
  'InfoWindow',
  'ListView',
  'getters',
  'getObjectDescription',
  'updateObjectDescription',
  'renameObject.js',
  'getObjectAcl.js',
  "libraryPage.switchUser({ username: ineligibleUser.username, password: '' })",
  './users.js',
  './objects.js',
  'since().expect()',
  'browser.pause',
  'waitUntil',
  'pageBuilder',
  'featureMapping.json',
  'constants/library.js',
  'output_file',
])

describe('references/implementer-task.md', () => {
  it('is the single home for placeholders, locators, and contracts', () => {
    const doc = readFileSync(TEMPLATE_PATH, 'utf8')
    for (const token of PLACEHOLDERS) {
      expect(doc, token).toContain(token)
    }
    for (const locator of LOCATORS) {
      expect(doc, locator).toContain(locator)
    }
    expect(doc).toContain('objectDescription.js')
    expect(doc).toContain('switchUser')
    expect(doc).toContain('InfoWindow')
    expect(doc).toContain('ListView')
    expect(doc).toContain('_01')
    expect(doc).toContain('_04')
    expect(doc).toContain('_05')
    expect(doc).toMatch(/no restore/i)
    expect(doc).toContain('getObjectDescription')
    expect(doc).toContain('updateObjectDescription')
    expect(doc).toContain('renameObject.js')
    expect(doc).toContain('getObjectAcl.js')
    expect(doc).toContain("libraryPage.switchUser({ username: ineligibleUser.username, password: '' })")
    expect(doc).toContain('./users.js')
    expect(doc).toContain('./objects.js')
    expect(doc).toContain('since().expect()')
    expect(doc).toContain('browser.pause')
    expect(doc).toContain('waitUntil')
    expect(doc).toContain('pageBuilder')
    expect(doc).toContain('featureMapping.json')
    expect(doc).toContain('constants/library.js')
    expect(doc).toContain('output_file')
    expect(doc).toContain('Work in {{WORKTREE}} only')
    expect(doc).toMatch(/Folder Library surfaces/)
    expect(doc).toContain('.icon-group_options')
    expect(doc).toContain('.mstrd-ExtraButtonsDropdown-popover')
    expect(doc).toContain('scrollElement')
  })
})

describe('fillImplementerTask', () => {
  let worktreePath

  afterEach(() => {
    if (worktreePath) rmSync(worktreePath, { recursive: true, force: true })
  })

  it('substitutes absolute worktree paths and keeps locator contracts', () => {
    worktreePath = mkdtempSync(join(tmpdir(), 'qa-wdio-fill-wt-'))
    const filled = fillImplementerTask({ worktreePath })

    expect(filled).toContain(worktreePath)
    expect(filled).not.toContain(LIVE_WEB_DOSSIER)
    expect(filled).not.toMatch(/\{\{[A-Z_]+\}\}/)
    expect(filled).toContain(`Work in ${worktreePath} only`)
    expect(filled).toContain(join(worktreePath, WDIO_SPEC_ELIGIBLE))
    expect(filled).toContain(join(worktreePath, WDIO_SPEC_PRIVILEGE))
    expect(filled).toContain(join(worktreePath, WDIO_OBJECTS_JS))
    expect(filled).toContain(join(worktreePath, WDIO_USERS_JS))
    expect(filled).toContain(join(worktreePath, WDIO_API_OBJECT_DESCRIPTION))
    expect(filled).toContain(join(worktreePath, WDIO_INFO_WINDOW))
    expect(filled).toContain(join(worktreePath, WDIO_LIST_VIEW))

    for (const locator of LOCATORS) {
      expect(filled, locator).toContain(locator)
    }
    for (const snippet of FILLED_CONTRACTS) {
      expect(filled, snippet).toContain(snippet)
    }
    expect(filled).toMatch(/no restore/i)
    expect(filled).toContain('_01')
    expect(filled).toContain('_04')
    expect(filled).toContain('_05')
    for (const id of BIND_FIXTURE_IDS) {
      expect(filled).not.toContain(id)
    }
    expect(filled).not.toMatch(/['"]hidden['"]/)
    expect(filled).toMatch(/Folder Library surfaces/)
    expect(filled).toContain('.icon-group_options')
    expect(filled).toContain('.mstrd-ExtraButtonsDropdown-popover')
    expect(filled).toContain('scrollElement')
  })

  it('does not mutate the input', () => {
    worktreePath = mkdtempSync(join(tmpdir(), 'qa-wdio-fill-wt-'))
    const input = { worktreePath }
    const before = JSON.stringify(input)
    fillImplementerTask(input)
    expect(JSON.stringify(input)).toBe(before)
  })
})

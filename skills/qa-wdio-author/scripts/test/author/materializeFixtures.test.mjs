import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  WDIO_API_OBJECT_DESCRIPTION,
  WDIO_INFO_WINDOW,
  WDIO_LIST_VIEW,
  WDIO_SPEC_ELIGIBLE,
  WDIO_SPEC_PRIVILEGE,
} from '../../lib/author/paths.mjs'
import { materializeAuthorFixtures } from '../../lib/author/materializeFixtures.mjs'

const readUnder = (root, relative) => readFileSync(join(root, relative), 'utf8')

describe('materializeAuthorFixtures', () => {
  let worktreePath

  beforeEach(() => {
    worktreePath = mkdtempSync(join(tmpdir(), 'qa-wdio-materialize-'))
  })

  afterEach(() => {
    rmSync(worktreePath, { recursive: true, force: true })
  })

  it('copies fixture specs/PO/api and does not write constants or featureMapping', async () => {
    await materializeAuthorFixtures(worktreePath)

    expect(readUnder(worktreePath, WDIO_SPEC_ELIGIBLE)).toContain('[BCED-5250_01]')
    const privilege = readUnder(worktreePath, WDIO_SPEC_PRIVILEGE)
    expect(privilege).toContain('_05')
    expect(privilege).toContain('switchUser')
    const api = readUnder(worktreePath, WDIO_API_OBJECT_DESCRIPTION)
    expect(api).toContain('getObjectDescription')
    expect(api).toContain('updateObjectDescription')
    expect(readUnder(worktreePath, WDIO_INFO_WINDOW)).toContain('library-item-info-edit-description')
    expect(readUnder(worktreePath, WDIO_LIST_VIEW)).toContain('library-item-info-edit-description')
    expect(existsSync(join(worktreePath, 'constants/library.js'))).toBe(false)
    expect(existsSync(join(worktreePath, 'featureMapping.json'))).toBe(false)
  })
})

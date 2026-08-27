import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { cloneJson, loadContractFixture } from '../contract/loadFixture.mjs'
import { configNeedsRewrite, updateConfigXml } from '../../lib/author/updateConfigXml.mjs'

const CONTRACT = loadContractFixture('tc-shape')
const CONFIG = CONTRACT.config_path
const CASE_ID = CONTRACT.selected_cases[0].id
const EXISTING_WITHOUT_TC = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<TestConfig>',
  '  <TestSuite id="keep" name="OtherSuite.spec.js">',
  '    <TC>TC99999_1</TC>',
  '  </TestSuite>',
  '</TestConfig>',
  '',
].join('\n')

describe('configNeedsRewrite', () => {
  it('returns false for existing text even when selected ids are missing', () => {
    expect(configNeedsRewrite({
      existingText: EXISTING_WITHOUT_TC,
      selectedCases: [{ id: CASE_ID }],
    })).toBe(false)
  })

  it('returns true when existingText is null', () => {
    expect(configNeedsRewrite({
      existingText: null,
      selectedCases: [{ id: CASE_ID }],
    })).toBe(true)
  })
})

describe('updateConfigXml', () => {
  let worktreePath

  beforeEach(() => {
    worktreePath = mkdtempSync(join(tmpdir(), 'qa-wdio-config-xml-'))
  })

  afterEach(() => {
    rmSync(worktreePath, { recursive: true, force: true })
  })

  it('does not rewrite an existing file when selected ids are missing', async () => {
    const dest = join(worktreePath, CONFIG)
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, EXISTING_WITHOUT_TC)
    const result = await updateConfigXml({
      worktreePath,
      contract: cloneJson(CONTRACT),
    })
    expect(result.written).toBe(false)
    expect(readFileSync(dest, 'utf8')).toBe(EXISTING_WITHOUT_TC)
    expect(readFileSync(dest, 'utf8')).not.toContain(CASE_ID)
  })

  it('writes the dest file when it is absent', async () => {
    const dest = join(worktreePath, CONFIG)
    const result = await updateConfigXml({
      worktreePath,
      contract: cloneJson(CONTRACT),
    })
    expect(result.written).toBe(true)
    expect(existsSync(dest)).toBe(true)
    expect(readFileSync(dest, 'utf8')).toContain(CASE_ID)
    expect(readFileSync(dest, 'utf8')).toContain('ReportEditor_sqlView_1.spec.js')
  })
})

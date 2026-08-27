import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { classifyRequest } from '../../lib/analyze/classifyRequest.mjs'

const SQL_VIEW_SPEC =
  'tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js'
const SOURCE = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../lib/analyze/classifyRequest.mjs',
)

describe('classifyRequest', () => {
  it('classifies a TC id', () => {
    expect(classifyRequest('Please keep coverage for TC81200_1')).toEqual({
      kind: 'tc',
      value: 'TC81200_1',
    })
  })

  it('classifies a repo-relative WDIO spec path', () => {
    expect(classifyRequest(`Author ${SQL_VIEW_SPEC}`)).toEqual({
      kind: 'spec_path',
      value: SQL_VIEW_SPEC,
    })
  })

  it('classifies prose when neither a TC nor a spec path is present', () => {
    const text = '  add a folder-filter suite that creates a new spec  '
    expect(classifyRequest(text)).toEqual({
      kind: 'prose',
      value: 'add a folder-filter suite that creates a new spec',
    })
  })

  it('prefers a spec path when a TC id is also present', () => {
    expect(classifyRequest(`TC81200_1 in ${SQL_VIEW_SPEC}`)).toEqual({
      kind: 'spec_path',
      value: SQL_VIEW_SPEC,
    })
  })

  it('does not encode tracer or SQL View literals in production', () => {
    const source = readFileSync(SOURCE, 'utf8')
    expect(source).not.toContain('TC81200_1')
    expect(source).not.toContain('ReportEditor_sqlView')
    expect(source).not.toContain('BCED-5250')
    expect(source).not.toContain('ItemInfo_Description')
    expect(source).not.toContain('itemInfoDescription')
    expect(source).not.toContain('homeDashboard')
    expect(source).not.toContain('homeReport')
    expect(source).not.toContain('folderDocument')
    expect(source).not.toContain('folderReport')
  })
})

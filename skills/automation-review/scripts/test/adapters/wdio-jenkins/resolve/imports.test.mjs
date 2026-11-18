import { describe, it, expect } from 'vitest'
import { candidatePaths, importBindings, isUnderRoot, parseSource, relativeImports, resolveRelative } from '../../../../lib/adapters/wdio-jenkins/resolve/imports.mjs'
import { SPECS, fixtureFiles } from './fixtureSources.mjs'

const files = fixtureFiles()

describe('resolveRelative', () => {
  it.each([
    [SPECS.menubar, '../../../constants/report.js', 'tests/wdio/constants/report.js'],
    [SPECS.rendering, '../../../../constants/index.js', 'tests/wdio/constants/index.js'],
    ['tests/wdio/specs/a/b.spec.js', './helpers/x.js', 'tests/wdio/specs/a/helpers/x.js'],
    ['tests/wdio/a.js', '../../../outside.js', null],
    ['tests/wdio/a.js', 'path', null],
  ])('%s + %s → %s', (from, spec, expected) => {
    expect(resolveRelative(from, spec)).toBe(expected)
  })
})

describe('candidatePaths / isUnderRoot', () => {
  it('tries .js, .ts and index.js for an extensionless import', () => {
    expect(candidatePaths('tests/wdio/utils/x')).toEqual(['tests/wdio/utils/x', 'tests/wdio/utils/x.js', 'tests/wdio/utils/x.ts', 'tests/wdio/utils/x/index.js'])
    expect(candidatePaths('tests/wdio/utils/x.js')).toEqual(['tests/wdio/utils/x.js'])
  })

  it('keeps only paths under specRoot and outside node_modules', () => {
    expect(isUnderRoot('tests/wdio/constants/report.js', 'tests/wdio')).toBe(true)
    expect(isUnderRoot('tests/wdio/node_modules/webdriverio/x.js', 'tests/wdio')).toBe(false)
    expect(isUnderRoot('src/app.js', 'tests/wdio')).toBe(false)
  })
})

describe('relativeImports', () => {
  it('lists the relative imports of a real spec, resolved to repo paths, in source order', () => {
    expect(relativeImports(files[SPECS.menubar], SPECS.menubar)).toEqual([
      'tests/wdio/config/setWindowSize.js',
      'tests/wdio/constants/report.js',
      'tests/wdio/utils/TakeScreenshot.js',
      'tests/wdio/api/logoutFromCurrentBrowser.js',
      'tests/wdio/constants/index.js',
    ])
  })

  it('skips bare package imports and falls back to a regex when the source does not parse', () => {
    const text = "import path from 'path';\nimport x from './x.js' with { type: 'json' } garbage(;\nexport * from '../y.js';"
    expect(relativeImports(text, 'tests/wdio/specs/a.spec.js')).toEqual(['tests/wdio/specs/x.js', 'tests/wdio/y.js'])
  })
})

describe('importBindings', () => {
  it('maps namespace, named and default imports to their modules', () => {
    const { ast } = parseSource(files[SPECS.menubar])
    const b = importBindings(ast, SPECS.menubar)
    expect(b.reportConstants).toEqual({ module: 'tests/wdio/constants/report.js', imported: '*' })
    expect(b.browserWindow).toEqual({ module: 'tests/wdio/constants/index.js', imported: 'browserWindow' })
    expect(b.setWindowSize).toEqual({ module: 'tests/wdio/config/setWindowSize.js', imported: 'default' })
  })

  it('parseSource reports an error instead of throwing', () => {
    expect(parseSource('const = ;').error).toMatch(/Unexpected token/)
  })
})

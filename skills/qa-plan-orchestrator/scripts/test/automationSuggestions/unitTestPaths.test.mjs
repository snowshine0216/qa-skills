import { describe, expect, it } from 'vitest'
import {
  extractDiffGitPaths,
  isImplementationSourcePath,
  isUnitTestPath,
} from '../../lib/automationSuggestions/unitTestPaths.mjs'

describe('isUnitTestPath', () => {
  it('matches dotted and underscored test/spec file names', () => {
    expect(isUnitTestPath('src/foo.test.ts')).toBe(true)
    expect(isUnitTestPath('src/foo.spec.jsx')).toBe(true)
    expect(isUnitTestPath('src/foo_test.py')).toBe(true)
    expect(isUnitTestPath('src/foo_spec.mjs')).toBe(true)
  })

  it('matches language-suffixed Test/Tests files', () => {
    expect(isUnitTestPath('COM/CDSSDocumentInstanceJSONTest.cpp')).toBe(true)
    expect(isUnitTestPath('COM/CDSSDocumentInstanceJSONTests.cpp')).toBe(true)
    expect(isUnitTestPath('src/SaveToFullJSONTest.java')).toBe(true)
    expect(isUnitTestPath('src/SaveToFullJSONTests.java')).toBe(true)
  })

  it('matches __tests__, unit, and unittests directory segments case-insensitively', () => {
    expect(isUnitTestPath('src/__tests__/footer.ts')).toBe(true)
    expect(isUnitTestPath('src/Unit/Footer.cpp')).toBe(true)
    expect(isUnitTestPath('src/UNITTESTS/Footer.java')).toBe(true)
  })

  it('does not treat WDIO, Playwright, Cypress, e2e, or integration paths as unit tests', () => {
    expect(isUnitTestPath('tests/wdio/footer.spec.js')).toBe(false)
    expect(isUnitTestPath('tests/playwright/footer.spec.ts')).toBe(false)
    expect(isUnitTestPath('cypress/e2e/footer.spec.js')).toBe(false)
    expect(isUnitTestPath('tests/e2e/footer.test.ts')).toBe(false)
    expect(isUnitTestPath('tests/integration/footer_test.py')).toBe(false)
  })

  it('does not match ordinary production paths', () => {
    expect(isUnitTestPath('production/src/components/report-footer/report-footer.tsx')).toBe(false)
    expect(isUnitTestPath('COM/SourceCode/DSSDocumentInstance/CDSSDocumentInstanceJSON.cpp')).toBe(false)
  })
})

describe('isImplementationSourcePath', () => {
  it('accepts implementation-source extensions including types-only files', () => {
    expect(isImplementationSourcePath('src/footer.c')).toBe(true)
    expect(isImplementationSourcePath('src/footer.cpp')).toBe(true)
    expect(isImplementationSourcePath('src/footer.h')).toBe(true)
    expect(isImplementationSourcePath('src/Footer.java')).toBe(true)
    expect(isImplementationSourcePath('src/footer.js')).toBe(true)
    expect(isImplementationSourcePath('src/footer.jsx')).toBe(true)
    expect(isImplementationSourcePath('src/footer.ts')).toBe(true)
    expect(isImplementationSourcePath('src/footer.tsx')).toBe(true)
    expect(isImplementationSourcePath('src/footer.mjs')).toBe(true)
    expect(isImplementationSourcePath('src/footer.py')).toBe(true)
    expect(isImplementationSourcePath('src/store/types.ts')).toBe(true)
    expect(isImplementationSourcePath('src/store/types.d.ts')).toBe(true)
  })

  it('excludes catalogs, markdown, lockfiles, snapshots, CSS, and images', () => {
    expect(isImplementationSourcePath('translations/productstrings.fdb')).toBe(false)
    expect(isImplementationSourcePath('locale/en.json')).toBe(false)
    expect(isImplementationSourcePath('locales/zh-CN.json')).toBe(false)
    expect(isImplementationSourcePath('README.md')).toBe(false)
    expect(isImplementationSourcePath('package-lock.json')).toBe(false)
    expect(isImplementationSourcePath('yarn.lock')).toBe(false)
    expect(isImplementationSourcePath('src/__snapshots__/footer.ts.snap')).toBe(false)
    expect(isImplementationSourcePath('src/footer.css')).toBe(false)
    expect(isImplementationSourcePath('src/footer.scss')).toBe(false)
    expect(isImplementationSourcePath('assets/icon.png')).toBe(false)
  })

  it('does not treat unit-test or e2e paths as implementation source', () => {
    expect(isImplementationSourcePath('src/footer.test.ts')).toBe(false)
    expect(isImplementationSourcePath('tests/wdio/footer.spec.js')).toBe(false)
  })
})

describe('extractDiffGitPaths', () => {
  it('parses b/ paths from diff --git lines and ignores non-diff text', () => {
    const patch = [
      'From 1234 Mon Sep 17 00:00:00 2001',
      'diff --git a/src/footer.tsx b/src/footer.tsx',
      '--- a/src/footer.tsx',
      '+++ b/src/footer.tsx',
      '@@ -1 +1 @@',
      '-old',
      '+new',
      'diff --git a/locale/en.json b/locale/en.json',
      '--- a/locale/en.json',
      '+++ b/locale/en.json',
    ].join('\n')
    expect(extractDiffGitPaths(patch)).toEqual(['src/footer.tsx', 'locale/en.json'])
  })
})

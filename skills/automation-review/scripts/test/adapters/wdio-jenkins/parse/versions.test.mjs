import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseVersions } from '../../../../lib/adapters/wdio-jenkins/parse/versions.mjs'

const fixture = (name) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', name), 'utf8')

const productBuild = (value, line) => ({ value, source: `console:L${line}`, kind: 'product-build' })

describe('parseVersions', () => {
  // The two numbers are different builds (Grok summaries: library 11.6.1200.00940, iserver
  // 11.6.1200.0079): the Library web build comes from its own line, the product build
  // (--save2DB.buildNumber) is the iServer fallback. One must never stand in for the other.
  it('reads the Library build from its line and the product build as iServer (DerivedElements #23)', () => {
    expect(parseVersions(fixture('derivedElements-23.console.txt'))).toEqual({
      library: { value: '11.6.1200.01281', source: 'console:L59', kind: 'version-line' },
      iserver: productBuild('11.6.1200.0104', 45),
    })
  })

  it('never fills the Library version from the product build', () => {
    const text = '+ npm run regression-CI -- --baseUrl=https://h/MicroStrategyLibrary/ --branch=m2021 --save2DB.buildNumber=11.6.1200.0104'
    expect(parseVersions(text)).toEqual({ library: null, iserver: productBuild('11.6.1200.0104', 1) })
  })

  it('falls back to LIBRARY_VERSION= / ISERVER_VERSION= lines', () => {
    const text = ['x', '+ export LIBRARY_VERSION=11.6.1200.01281', "ISERVER_VERSION='11.6.1200.00555'"].join('\n')
    expect(parseVersions(text)).toEqual({
      library: { value: '11.6.1200.01281', source: 'console:L2', kind: 'env-var' },
      iserver: { value: '11.6.1200.00555', source: 'console:L3', kind: 'env-var' },
    })
  })

  it('falls back to generic version lines and ignores a non-version "0"', () => {
    const text = [
      '[0-0] Library version is: 0',
      '[0-1] Library version is: 11.6.1100.01311',
      'Intelligence Server version: 11.6.1100.0042',
    ].join('\n')
    expect(parseVersions(text)).toEqual({
      library: { value: '11.6.1100.01311', source: 'console:L2', kind: 'version-line' },
      iserver: { value: '11.6.1100.0042', source: 'console:L3', kind: 'version-line' },
    })
  })

  it('returns null for each version that is absent', () => {
    expect(parseVersions('[0-0] Library version is: 0\nNVM_VERSION=v0.40.1')).toEqual({ library: null, iserver: null })
  })
})

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnvLine, tokenizeArgs } from '../../../../lib/adapters/wdio-jenkins/parse/envLine.mjs'

const fixture = (name) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', name), 'utf8')

describe('parseEnvLine on DerivedElements #23', () => {
  const env = parseEnvLine(fixture('derivedElements-23.console.txt'))

  it('extracts the run environment from the + npm run regression-CI line', () => {
    expect(env).toEqual({
      baseUrl: 'https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/',
      ciUser: 'tqmsuser',
      ciPassword: { value: '', secret: true },
      webServerUser: 'mstr',
      webServerPassword: { value: '***', secret: true },
      branch: 'm2021',
      productBuild: '11.6.1200.0104',
      configXml: 'specs/regression/config/reportEditor/ReportEditor_derivedElements.config.xml',
      line: 45,
    })
  })
})

describe('parseEnvLine variants', () => {
  it('reads Reset #72 (unquoted owner, extra dbUrl arg) without leaking dbUrl', () => {
    const env = parseEnvLine(fixture('reset-72.console.txt'))
    expect(env.ciUser).toBe('tester_auto')
    expect(env.productBuild).toBe('11.6.1200.0079')
    expect(env.line).toBe(5)
    expect(JSON.stringify(env)).not.toContain('postgresql')
  })

  it('reads the afternoon `npm run regression-ABA --` form (Snapshots_Blade #781)', () => {
    const env = parseEnvLine(fixture('snapshotsBlade-781.console.txt'))
    expect(env).toMatchObject({
      baseUrl: 'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/',
      ciUser: 'app',
      ciPassword: { value: '', secret: true },
      branch: 'm2021',
      productBuild: '11.6.1200.0056',
      configXml: 'specs/regression/config/snapshots/SnapshotsBlade.config.xml',
      line: 5,
    })
  })

  it('reads the `npm run regression-CI-HQ --` form', () => {
    const text = '+ npm run regression-CI-HQ -- --xml=specs/regression-hq/config/ListView_Issues.config.xml --branch=m2021'
    expect(parseEnvLine(text)).toMatchObject({
      configXml: 'specs/regression-hq/config/ListView_Issues.config.xml',
      branch: 'm2021',
      line: 1,
    })
  })

  it('takes quoted password values whole (spaces and quotes) as secrets', () => {
    const env = parseEnvLine(`+ npm run regression-CI -- --params.credentials.password='s3cr et' --params.credentials.webServerPassword="abc" --branch=m2021`)
    expect(env.ciPassword).toEqual({ value: 's3cr et', secret: true })
    expect(env.webServerPassword).toEqual({ value: 'abc', secret: true })
  })

  it('marks a non-empty password secret and handles a line without "+ "', () => {
    const env = parseEnvLine("npm run regression-CI -- --params.credentials.password=s3cr3t '--branch=m2021'")
    expect(env.ciPassword).toEqual({ value: 's3cr3t', secret: true })
    expect(env.branch).toBe('m2021')
    expect(env.webServerPassword).toBeNull()
    expect(env.baseUrl).toBeNull()
  })

  it('ignores artifact-repo logins and other password lines', () => {
    const text = [
      '+ npm login --registry=https://artifacts.example/npm --password=artifactPw',
      '+ docker login -u ci --password=dockerPw artifacts.example',
      '+ npm run regression-CI -- --params.credentials.username=u --branch=m2021',
    ].join('\n')
    const env = parseEnvLine(text)
    expect(env.ciUser).toBe('u')
    expect(env.ciPassword).toBeNull()
    expect(env.line).toBe(3)
  })

  it('does not take the wdio run line echoed by npm', () => {
    const text = '> cross-env HEADLESS=1 wdio run ./wdio.conf.ts --branch=m2021 --baseUrl=https://x/'
    expect(parseEnvLine(text)).toBeNull()
  })
})

describe('tokenizeArgs', () => {
  it('splits on whitespace and honors single and double quotes', () => {
    expect(tokenizeArgs(`--a=1 '--owner=QA Owner' "--p=Library Web - Part2" --empty=`)).toEqual([
      '--a=1',
      '--owner=QA Owner',
      '--p=Library Web - Part2',
      '--empty=',
    ])
  })
})

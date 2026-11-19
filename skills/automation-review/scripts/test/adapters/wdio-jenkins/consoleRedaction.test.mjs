// Judges never see the raw console: extract builds a redacted copy per console (the console
// redactor plus every secret value known for the job's cases) and points each case's
// console-excerpt evidence at it; excerpts, attempt messages and actual are scrubbed the same way.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolved, toPublic, validateCase } from '../../../../../../lib/qa-review/index.mjs'
import { jobSecrets, redactedConsoleFile } from '../../../lib/adapters/wdio-jenkins/consoleRedaction.mjs'
import { extract, extractWithConsole } from '../../../lib/adapters/wdio-jenkins/extract.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'parse', 'fixtures')
const fixture = (name) => readFileSync(join(FIXTURES, name), 'utf8')
const sha256 = (text) => createHash('sha256').update(text).digest('hex')
const CONTEXT = Object.freeze({ runId: 'reporteditor:2026-11-18', profile: { id: 'reporteditor', testRepo: { specRoot: 'tests/wdio' } } })
const CONSOLE = 'evidence/_consoles/LibraryWeb_Report_DerivedElements_23.txt'
const REDACTED = 'evidence/_consoles/LibraryWeb_Report_DerivedElements_23.redacted.txt'
const CI_PW = 's3cr et'
const WEB_PW = 'w3bPass!'

const raw = (consoleText) => ({
  job: 'LibraryWeb_Report_DerivedElements', source: 'ReportEditor', parent: null,
  build: { number: 23, url: 'http://jenkins.test:8080/job/LibraryWeb_Report_DerivedElements/23/', timestamp: Date.parse('2026-11-17T22:50:00Z'), result: 'FAILURE' },
  consolePath: CONSOLE, consoleText, consoleError: null,
})

// The env line with unmasked passwords, and the CI password echoed in a failure message and the tail.
const leakyConsole = () => fixture('derivedElements-23.console.txt')
  .replace('--params.credentials.password= ', `--params.credentials.password='${CI_PW}' `)
  .replace('--params.credentials.webServerPassword=***', `--params.credentials.webServerPassword="${WEB_PW}"`)
  .replace('      - Failed:The existing Item Category should contain exactly one Books - Miscellaneous', `      - Failed:login as tqmsuser/${CI_PW} rejected`)
  .replace('Finished: FAILURE', `retry with ${WEB_PW} password=a&b\nFinished: FAILURE`)

describe('redactedConsoleFile', () => {
  it('names the redacted copy next to the raw console', () => {
    expect(redactedConsoleFile(CONSOLE)).toBe(REDACTED)
  })
})

describe('jobSecrets', () => {
  it('collects the spec, CI and web-server passwords of every case of the job', () => {
    const kase = (password) => ({ account: { password: resolved(password, 'spec:x', { secret: true }), ciPassword: resolved(CI_PW, 'console:L1', { secret: true }), webServerPassword: resolved(WEB_PW, 'console:L1', { secret: true }) } })
    expect(jobSecrets([kase('specPw-1'), kase('specPw-2')]).sort()).toEqual([CI_PW, 'specPw-1', 'specPw-2', WEB_PW].sort())
  })
})

describe('extractWithConsole: a console whose env line has unmasked passwords', () => {
  const { cases, console: redacted } = extractWithConsole(raw(leakyConsole()), CONTEXT)
  const tc01 = cases.find((c) => c.tcId === 'BCIN-152_01')

  it('carries the CI and web-server passwords as secret fields on every case, even with its own password', () => {
    expect(tc01.account.ciPassword).toEqual({ value: CI_PW, source: 'console:L45', secret: true })
    expect(tc01.account.webServerPassword).toEqual({ value: WEB_PW, source: 'console:L45', secret: true })
    const publicText = JSON.stringify(cases.map(toPublic))
    expect(publicText).not.toContain(CI_PW)
    expect(publicText).not.toContain(WEB_PW)
  })

  it('returns the redacted copy: no password in it, GUIDs kept', () => {
    expect(redacted.path).toBe(REDACTED)
    expect(redacted.text).not.toContain(CI_PW)
    expect(redacted.text).not.toContain(WEB_PW)
    expect(redacted.text).not.toContain('&b')
    expect(redacted.text).toContain('A4C8722111E7BDA43EAE0080EF25C3BD')
  })

  it('points every console-excerpt evidence entry at the redacted copy with its sha256', () => {
    const entries = cases.flatMap((c) => c.evidence.filter((e) => e.kind === 'console-excerpt'))
    expect(entries.length).toBe(cases.length)
    expect(entries.every((e) => e.path === REDACTED && e.sha256 === sha256(redacted.text))).toBe(true)
    expect(JSON.stringify(cases)).not.toContain(CONSOLE)
  })

  it('scrubs the known secrets from excerpts, attempt messages and actual; job-level tail included', () => {
    const text = JSON.stringify(cases.map((c) => [c.excerpt, c.attempts, c.actual]))
    expect(text).not.toContain(CI_PW)
    expect(text).not.toContain(WEB_PW)
    expect(cases.map((c) => validateCase(c).errors).flat()).toEqual([])
  })

  it('extract returns the same cases', () => {
    expect(extract(raw(leakyConsole()), CONTEXT)).toEqual(cases)
  })
})

describe('extractWithConsole: job-level console tail', () => {
  it('redacts the tail of a console with no failed TC list the same way', () => {
    const text = [
      `+ npm run regression-CI -- --params.credentials.password='${CI_PW}' --branch=m2021`,
      `echo ${CI_PW}`, 'webServerPassword="abc"', 'password=a&b', 'Finished: FAILURE',
    ].join('\n')
    const { cases, console: redacted } = extractWithConsole(raw(text), CONTEXT)
    expect(cases.map((c) => c.tcId)).toEqual(['LibraryWeb_Report_DerivedElements#job'])
    for (const leak of [CI_PW, 'abc', '&b']) {
      expect(cases[0].excerpt).not.toContain(leak)
      expect(redacted.text).not.toContain(leak)
    }
  })
})

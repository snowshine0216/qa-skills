// The one module that calls Jira (through the jira-cli wrappers), against a fake jira / curl on PATH.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createJiraIo, createdKey, reasonOf, restErrorText, searchKeys } from '../../lib/file/jiraIo.mjs'
import { FAKE_TOKEN, fakeCalls, fakeJira } from './fakeJira.mjs'

let dir
beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'ar-jira-io-'))) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const io = (behaviour) => createJiraIo({ env: fakeJira(dir, behaviour) })

describe('pure parts', () => {
  it('reasonOf: an "Error:" first line is joined with the detail lines after it, capped at 300 characters', () => {
    expect(reasonOf({ code: 1, stderr: '\nError:\ncustomfield_10040: Regression is required.\n', stdout: '' }))
      .toBe('Error: customfield_10040: Regression is required.')
    expect(reasonOf({ code: 1, stderr: 'Error:\n  a: x is required.\n\n  b: y is required.\n', stdout: '' })).toBe('Error: a: x is required. b: y is required.')
    expect(reasonOf({ code: 1, stderr: 'Error: field priority is invalid\nmore\n', stdout: '' })).toBe('Error: field priority is invalid')
    expect(reasonOf({ code: 1, stderr: `Error:\n${'x'.repeat(400)}\n`, stdout: '' })).toHaveLength(300)
    expect(reasonOf({ code: 1, stderr: 'Error:\n', stdout: '' })).toBe('Error:')
    expect(reasonOf({ code: 7, stderr: '', stdout: '' })).toBe('exit 7')
  })

  it("restErrorText: Jira's error body as 'id: message' entries (errorMessages first), else null", () => {
    expect(restErrorText('{"errorMessages":[],"errors":{"customfield_10422":"The Release value must be an object"}}'))
      .toBe('customfield_10422: The Release value must be an object')
    expect(restErrorText('{"errorMessages":["Field priority is invalid."],"errors":{"a":"x","b":"y"}}')).toBe('Field priority is invalid.; a: x; b: y')
    expect(restErrorText(`{"errorMessages":[],"errors":{"a":"${'x'.repeat(400)}"}}`)).toHaveLength(300)
    expect(restErrorText('{"errorMessages":[],"errors":{}}')).toBeNull()
    expect(restErrorText('<html>502</html>')).toBeNull()
    expect(restErrorText('')).toBeNull()
  })

  it('restErrorText: a secret value in the body is redacted before the cap', () => {
    expect(restErrorText('{"errorMessages":["bad login tok-9 for x"],"errors":{}}', ['tok-9'])).toBe('bad login [redacted] for x')
  })

  it('searchKeys: issue keys one per line, anything else dropped', () => {
    expect(searchKeys('BCIN-1\n  BCIN-22 \nwarning: x\n')).toEqual(['BCIN-1', 'BCIN-22'])
  })

  it('createdKey: the raw JSON key, else a key of the project in the text, else null', () => {
    expect(createdKey('{"key":"BCIN-7"}', 'BCIN')).toBe('BCIN-7')
    expect(createdKey('✓ Issue created\nhttps://x.atlassian.net/browse/BCIN-8', 'BCIN')).toBe('BCIN-8')
    expect(createdKey('nothing', 'BCIN')).toBeNull()
  })
})

describe('search', () => {
  it('a hit: the keys, through search-jira.sh with the project flag and the JQL', async () => {
    expect(await io({ FAKE_JIRA_SEARCH: 'hit' }).search({ project: 'BCIN', jql: 'project = "BCIN" AND x' })).toEqual({ ok: true, keys: ['BCIN-120', 'BCIN-99'] })
    const [call] = fakeCalls(dir)
    expect(call.argv.slice(0, 2)).toEqual(['issue', 'list'])
    expect(call.argv).toEqual(expect.arrayContaining(['-q', 'project = "BCIN" AND x', '--project', 'BCIN', '--plain', '--no-headers', '--columns', 'key']))
  })

  it("a miss (jira-cli's \"No result found\", exit 1) is no keys, not a failure", async () => {
    expect(await io({ FAKE_JIRA_SEARCH: 'miss' }).search({ project: 'BCIN', jql: 'q' })).toEqual({ ok: true, keys: [] })
  })

  it('an error is a failure with a reason and no token', async () => {
    const out = await io({ FAKE_JIRA_SEARCH: 'fail' }).search({ project: 'BCIN', jql: 'q' })
    expect(out).toMatchObject({ ok: false })
    expect(out.reason).toContain('401 Unauthorized')
    expect(out.reason).not.toContain(FAKE_TOKEN)
  })
})

describe('create: extra secrets (the test login password) are redacted before the 300-char cut (review 7)', () => {
  const PW = 'Pw-Straddle-300-XYZ'
  const refused = (stdout) => createJiraIo({ env: { JIRA_API_TOKEN: 'tok-1' }, run: async () => ({ code: 1, stdout, stderr: '' }) })

  it('a password quoted across char 300 of the Jira error body: no part of it is left', async () => {
    const message = `${'x'.repeat(285)} Login: ${PW} is too long`
    const out = await refused(JSON.stringify({ errorMessages: [message], errors: {} })).create({ payloadFile: 'p.json', project: 'BCIN', secrets: [PW] })
    expect(out.ok).toBe(false)
    expect(out.reason).not.toContain('Pw-')
    expect(out.reason).toBe(`jira issue create failed: ${`${'x'.repeat(285)} Login: [redacted] is too long`.slice(0, 300)}`)
  })

  it('a password with a quote and a backslash: its raw and its JSON-escaped forms are both redacted', async () => {
    const pw = 'q"uo\\te-77'
    const escaped = JSON.stringify(pw).slice(1, -1)
    const body = JSON.stringify({ errorMessages: [`raw ${pw}`, `echoed {"text":"${escaped}"}`], errors: {} })
    const out = await refused(body).create({ payloadFile: 'p.json', project: 'BCIN', secrets: [pw] })
    expect(out.reason).toBe('jira issue create failed: raw [redacted]; echoed {"text":"[redacted]"}')
    expect(reasonOf({ code: 1, stderr: `Error: {"text":"${escaped}"}`, stdout: '' }, [pw])).toBe('Error: {"text":"[redacted]"}')
  })
})

describe('create, comment, attach', () => {
  const payloadFile = () => {
    const file = join(dir, 'create.json')
    writeFileSync(file, JSON.stringify({ fields: { project: { key: 'BCIN' }, summary: 'S' } }))
    return file
  }

  it('create: create-jira.sh POSTs the payload file; the key from the created issue JSON', async () => {
    expect(await io().create({ payloadFile: payloadFile(), project: 'BCIN' })).toEqual({ ok: true, key: 'BCIN-777' })
    const [call] = fakeCalls(dir)
    expect(call.argv).toEqual(expect.arrayContaining(['curl', 'POST', 'https://example.atlassian.net/rest/api/3/issue']))
    expect(JSON.parse(call.body)).toEqual({ fields: { project: { key: 'BCIN' }, summary: 'S' } })
    expect(call.argv.join('\n')).not.toContain(FAKE_TOKEN)
  })

  it("create failure: the reason is Jira's error body, field id first, never the token", async () => {
    const out = await io({ FAKE_JIRA_CREATE: 'version' }).create({ payloadFile: payloadFile(), project: 'BCIN' })
    expect(out).toEqual({ ok: false, reason: 'jira issue create failed: customfield_10422: The Release value must be an object' })
    const other = await io({ FAKE_JIRA_CREATE: 'fail' }).create({ payloadFile: payloadFile(), project: 'BCIN' })
    expect(other).toEqual({ ok: false, reason: 'jira issue create failed: Field priority is invalid.' })
    expect(JSON.stringify([out, other])).not.toContain(FAKE_TOKEN)
  })

  it('create: no Jira body (refused before the request) falls back to the wrapper\'s first error line', async () => {
    const out = await io().create({ payloadFile: join(dir, 'missing.json'), project: 'BCIN' })
    expect(out).toMatchObject({ ok: false, reason: expect.stringMatching(/^jira issue create failed: create-jira\.sh: not a readable file/) })
    expect(fakeCalls(dir)).toEqual([])
  })

  it('users: the account ids resolve-jira-user.sh returns', async () => {
    expect(await io().users('qa@example.com')).toEqual({ ok: true, ids: ['5b10a2844c20165700ede21g'] })
    expect(await io({ FAKE_JIRA_USERS: 'none' }).users('nobody@example.com')).toEqual({ ok: true, ids: [] })
  })

  it("customFields: the operator's jira-cli config (issue.fields.custom)", async () => {
    const out = await io().customFields()
    expect(out.ok).toBe(true)
    expect(out.fields).toContainEqual({ name: 'Release', key: 'customfield_10422', datatype: 'version' })
  })

  it('comment: jira issue comment add <key> --template <file> --no-input', async () => {
    const bodyFile = join(dir, 'c.md')
    writeFileSync(bodyFile, 'the comment')
    expect(await io().comment({ key: 'BCIN-99', bodyFile })).toEqual({ ok: true })
    const [call] = fakeCalls(dir)
    expect(call.argv).toEqual(['issue', 'comment', 'add', 'BCIN-99', '--template', bodyFile, '--no-input'])
    expect(call.body).toBe('the comment')
    expect((await io({ FAKE_JIRA_COMMENT: 'fail' }).comment({ key: 'BCIN-99', bodyFile })).ok).toBe(false)
  })

  it('attach: attach-jira.sh uploads the files; nothing to attach is a no-op', async () => {
    const shot = join(dir, 'attempt-1.png')
    writeFileSync(shot, 'png')
    expect(await io().attach({ key: 'BCIN-99', files: [shot] })).toEqual({ ok: true, attached: ['attempt-1.png'] })
    expect(fakeCalls(dir)[0].argv).toContain('https://example.atlassian.net/rest/api/3/issue/BCIN-99/attachments')
    expect(await io().attach({ key: 'BCIN-99', files: [] })).toEqual({ ok: true, attached: [] })
    expect(fakeCalls(dir)).toHaveLength(1)
    expect((await io({ FAKE_CURL: 'fail' }).attach({ key: 'BCIN-99', files: [shot] })).ok).toBe(false)
  })
})

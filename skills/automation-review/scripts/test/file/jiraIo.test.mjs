// The one module that calls Jira (through the jira-cli wrappers), against a fake jira / curl on PATH.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createArgs, createJiraIo, createdKey, reasonOf, searchKeys } from '../../lib/file/jiraIo.mjs'
import { FAKE_TOKEN, fakeCalls, fakeJira } from './fakeJira.mjs'

let dir
beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'ar-jira-io-'))) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const io = (behaviour) => createJiraIo({ env: fakeJira(dir, behaviour) })
const FIELDS = { project: 'BCIN', issueType: 'Bug', components: ['Report Editor'], priority: 'High', assignee: 'qa@example.com', labels: ['areview', 'ai-discovered'] }

describe('pure parts', () => {
  it('createArgs: the profile fields as jira-cli flags, every label and component, no prompt, JSON out', () => {
    expect(createArgs({ fields: FIELDS, summary: 'S', bodyFile: '/b.md' })).toEqual([
      'issue', 'create', '-p', 'BCIN', '-t', 'Bug', '-s', 'S', '-T', '/b.md', '--no-input', '--raw',
      '-y', 'High', '-a', 'qa@example.com', '-l', 'areview', '-l', 'ai-discovered', '-C', 'Report Editor',
    ])
    expect(createArgs({ fields: { ...FIELDS, priority: null, assignee: null, components: [] }, summary: 'S', bodyFile: '/b.md' })).not.toContain('-y')
  })

  it('createArgs: the profile custom fields and the build number as --custom key=value (BCIN Defect)', () => {
    const fields = { project: 'BCIN', issueType: 'Defect', components: [], priority: 'Low', assignee: null, labels: ['ai-discovered'], custom: { regression: 'Yes', release: '26.12' }, buildNumber: 'build-number' }
    expect(createArgs({ fields, summary: 'S', bodyFile: '/b.md', libraryVersion: '11.6.1200.01647' })).toEqual([
      'issue', 'create', '-p', 'BCIN', '-t', 'Defect', '-s', 'S', '-T', '/b.md', '--no-input', '--raw',
      '-y', 'Low', '-l', 'ai-discovered',
      '--custom', 'regression=Yes', '--custom', 'release=26.12', '--custom', 'build-number=11.6.1200.01647',
    ])
  })

  it('reasonOf: an "Error:" first line is joined with the detail lines after it, capped at 300 characters', () => {
    expect(reasonOf({ code: 1, stderr: '\nError:\ncustomfield_10040: Regression is required.\n', stdout: '' }))
      .toBe('Error: customfield_10040: Regression is required.')
    expect(reasonOf({ code: 1, stderr: 'Error:\n  a: x is required.\n\n  b: y is required.\n', stdout: '' })).toBe('Error: a: x is required. b: y is required.')
    expect(reasonOf({ code: 1, stderr: 'Error: field priority is invalid\nmore\n', stdout: '' })).toBe('Error: field priority is invalid')
    expect(reasonOf({ code: 1, stderr: `Error:\n${'x'.repeat(400)}\n`, stdout: '' })).toHaveLength(300)
    expect(reasonOf({ code: 1, stderr: 'Error:\n', stdout: '' })).toBe('Error:')
    expect(reasonOf({ code: 7, stderr: '', stdout: '' })).toBe('exit 7')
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

describe('create, comment, attach', () => {
  it('create: the key from the raw output; the body from the template file', async () => {
    const bodyFile = join(dir, 'b.md')
    writeFileSync(bodyFile, 'the description')
    expect(await io().create({ fields: FIELDS, summary: 'S', bodyFile })).toEqual({ ok: true, key: 'BCIN-777' })
    expect(fakeCalls(dir)[0].body).toBe('the description')
  })

  it('create failure', async () => {
    const bodyFile = join(dir, 'b.md')
    writeFileSync(bodyFile, 'the description')
    const out = await io({ FAKE_JIRA_CREATE: 'fail' }).create({ fields: FIELDS, summary: 'S', bodyFile })
    expect(out).toMatchObject({ ok: false, reason: expect.stringContaining('priority is invalid') })
  })

  it('create: the custom fields reach jira-cli; a multi-line "Error:" keeps its detail in the reason', async () => {
    const bodyFile = join(dir, 'b.md')
    writeFileSync(bodyFile, 'the description')
    const fields = { ...FIELDS, custom: { regression: 'Yes' }, buildNumber: 'build-number' }
    const out = await io({ FAKE_JIRA_CREATE: 'required' }).create({ fields, summary: 'S', bodyFile, libraryVersion: '11.6.1200.01647' })
    expect(out).toEqual({ ok: false, reason: 'jira issue create failed: Error: customfield_10040: Regression is required.' })
    expect(fakeCalls(dir)[0].argv).toEqual(expect.arrayContaining(['--custom', 'regression=Yes', '--custom', 'build-number=11.6.1200.01647']))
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

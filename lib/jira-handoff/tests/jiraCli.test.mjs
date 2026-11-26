import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createJiraCli } from '../jiraCli.mjs'

const fakeRun = (replies) => {
  const calls = []
  const run = async (script, args) => {
    const name = script.split('/').at(-1)
    calls.push({ name, args, payload: name === 'comment-jira.sh' ? JSON.parse(readFileSync(args[1], 'utf8')) : null })
    return replies[name] ?? { code: 0, stdout: '{}', stderr: '' }
  }
  return { run, calls }
}

describe('createJiraCli', () => {
  it('view parses the raw issue from jira-run.sh issue view --raw', async () => {
    const { run, calls } = fakeRun({ 'jira-run.sh': { code: 0, stdout: '{"key":"A-1","fields":{}}', stderr: '' } })
    expect(await createJiraCli({ run }).view('A-1')).toEqual({ ok: true, issue: { key: 'A-1', fields: {} } })
    expect(calls[0]).toMatchObject({ name: 'jira-run.sh', args: ['issue', 'view', 'A-1', '--raw'] })
  })
  it('move transitions by destination status with transition-jira.sh', async () => {
    const { run, calls } = fakeRun({})
    expect(await createJiraCli({ run }).move('A-1', 'Validation In Progress')).toEqual({ ok: true })
    expect(calls[0]).toMatchObject({ name: 'transition-jira.sh', args: ['A-1', 'Validation In Progress'] })
  })
  it('a reason drops terminal colour codes', async () => {
    const { run } = fakeRun({ 'transition-jira.sh': { code: 1, stdout: '', stderr: '\u001b[0;31m✗\u001b[0m no transition' } })
    expect(await createJiraCli({ run }).move('A-1', 'X')).toEqual({ ok: false, reason: '✗ no transition' })
  })
  it('attach uses attach-jira.sh', async () => {
    const { run, calls } = fakeRun({ 'attach-jira.sh': { code: 0, stdout: '{"key":"A-1","attached":["p.zip"]}', stderr: '' } })
    expect(await createJiraCli({ run }).attach('A-1', '/tmp/p.zip')).toEqual({ ok: true, attached: ['p.zip'] })
    expect(calls[0].args).toEqual(['A-1', '/tmp/p.zip'])
  })
  it('comment posts {body: doc} through comment-jira.sh and returns the id', async () => {
    const { run, calls } = fakeRun({ 'comment-jira.sh': { code: 0, stdout: '{"key":"A-1","id":"77"}', stderr: '' } })
    const doc = { version: 1, type: 'doc', content: [] }
    expect(await createJiraCli({ run }).comment('A-1', doc)).toEqual({ ok: true, id: '77' })
    expect(calls[0].payload).toEqual({ body: doc })
  })
  it('a failed call is { ok: false, reason } with the first stderr line', async () => {
    const { run } = fakeRun({ 'attach-jira.sh': { code: 1, stdout: '', stderr: 'attach-jira.sh: upload to A-1 failed\nmore' } })
    expect(await createJiraCli({ run }).attach('A-1', 'f')).toEqual({ ok: false, reason: 'attach-jira.sh: upload to A-1 failed' })
  })
  it('an unparseable view is a failure', async () => {
    const { run } = fakeRun({ 'jira-run.sh': { code: 0, stdout: 'nope', stderr: '' } })
    expect(await createJiraCli({ run }).view('A-1')).toEqual({ ok: false, reason: 'issue view A-1 returned no JSON' })
  })
})

// The I/O edge that reads the operator's request off disk.
//
// Real temp files rather than a mocked fs: the whole point of this module is
// what happens when the file is missing, unreadable, or empty, and a mock would
// be asserting my own idea of those errors rather than the ones node raises.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureOperatorRequest, REQUEST_FILE_ENV } from '../../lib/run-context/operatorRequestCapture.mjs'

const REQUEST = 'qa BCIN-8194 in the tec.labs env, focus on the email-notification toggle'
let dir
const silent = { log: () => {} }

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'qbt-operator-request-'))
  writeFileSync(join(dir, 'request.txt'), `${REQUEST}\n`, 'utf8')
  writeFileSync(join(dir, 'empty.txt'), '   \n', 'utf8')
  mkdirSync(join(dir, 'a-directory'))
})

afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('captureOperatorRequest', () => {
  it('reads the file and records it on the run', async () => {
    const result = await captureOperatorRequest({}, { env: { [REQUEST_FILE_ENV]: join(dir, 'request.txt') }, io: silent })
    expect(result.captured).toBe(true)
    expect(result.run.operator_request.text).toBe(REQUEST)
    expect(result.run.operator_request.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(result.run.operator_request.source).toBe(join(dir, 'request.txt'))
  })

  it('returns a NEW run rather than mutating the one it was given', async () => {
    const run = { pw_session_name: 'session-1' }
    const result = await captureOperatorRequest(run, { env: { [REQUEST_FILE_ENV]: join(dir, 'request.txt') }, io: silent })
    expect(run).toEqual({ pw_session_name: 'session-1' })
    expect(result.run.pw_session_name).toBe('session-1')
  })

  // This skill has no requestModel consumer, so inventing the field would
  // create a second place a reader could reasonably expect routing to come from.
  it('does not invent a raw_user_request_text field this skill has no consumer for', async () => {
    const result = await captureOperatorRequest({}, { env: { [REQUEST_FILE_ENV]: join(dir, 'request.txt') }, io: silent })
    expect(result.run).not.toHaveProperty('raw_user_request_text')
  })
})

// A capture gap must never be a pipeline fault. This skill's job is to execute
// a QA plan in a browser; an observability sidecar that could not be read is
// not a reason to refuse to start.
describe('captureOperatorRequest — a gap is reported, never thrown', () => {
  it.each([
    ['no env var is set', {}],
    ['the file does not exist', { [REQUEST_FILE_ENV]: join('/nonexistent', 'request.txt') }],
    ['the path is a directory', { [REQUEST_FILE_ENV]: join(tmpdir(), 'a-directory') }],
    ['the env var is whitespace', { [REQUEST_FILE_ENV]: '   ' }],
  ])('%s — returns the run unchanged with a reason', async (_label, env) => {
    const run = { pw_session_name: 'session-1' }
    const result = await captureOperatorRequest(run, { env, io: silent })
    expect(result.captured).toBe(false)
    expect(result.reason).toBeTruthy()
    expect(result.run).toEqual(run)
  })

  it('treats a whitespace-only file as no capture rather than an empty request', async () => {
    const result = await captureOperatorRequest({}, { env: { [REQUEST_FILE_ENV]: join(dir, 'empty.txt') }, io: silent })
    expect(result.captured).toBe(false)
    expect(result.run.operator_request).toBeUndefined()
  })

  it('names the path and the errno so an operator can fix the typo', async () => {
    const missing = join(dir, 'typo.txt')
    const result = await captureOperatorRequest({}, { env: { [REQUEST_FILE_ENV]: missing }, io: silent })
    expect(result.reason).toContain(missing)
    expect(result.reason).toContain('ENOENT')
  })
})

// The I/O edge that reads the operator's request off disk.
//
// Real temp files rather than a mocked fs: this module exists for what happens
// when the file is missing, unreadable or empty, and a mock would assert my own
// idea of those errors rather than the ones node raises.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureOperatorRequest, REQUEST_FILE_ENV, OPERATOR_CHECKS_WRITE_FAILED_EXIT } from '../../lib/phase0/operatorRequestCapture.mjs'

const REQUEST = 'qa BCIN-8194, read https://microstrategy.atlassian.net/wiki/spaces/TPAC/pages/1/x\n'
  + 'and do not enter defect-analysis mode'
let dir
const silent = { log: () => {} }

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'fqpo-operator-request-'))
  writeFileSync(join(dir, 'request.txt'), `${REQUEST}\n`, 'utf8')
  writeFileSync(join(dir, 'empty.txt'), '  \n', 'utf8')
  mkdirSync(join(dir, 'a-directory'))
})

afterAll(() => rmSync(dir, { recursive: true, force: true }))

const env = (path) => ({ [REQUEST_FILE_ENV]: path })

describe('captureOperatorRequest', () => {
  // THE POINT OF THE WHOLE CHANGE. requestModel.mjs's parseRawRequestText has
  // mined task.raw_user_request_text for the seed Confluence URL and the
  // supporting issue keys since it was written, and nothing ever set it.
  it('writes the text into the field requestModel has always read', async () => {
    const task = {}
    const run = {}
    const result = await captureOperatorRequest(task, run, { env: env(join(dir, 'request.txt')), io: silent })
    expect(result.captured).toBe(true)
    expect(task.raw_user_request_text).toBe(REQUEST)
  })

  it('records the provenance on the run beside its hash', async () => {
    const run = {}
    await captureOperatorRequest({}, run, { env: env(join(dir, 'request.txt')), io: silent })
    expect(run.operator_request).toMatchObject({ text: REQUEST, source: join(dir, 'request.txt') })
    expect(run.operator_request.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(run.operator_request.captured_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  // The capture runs before applyRequestModel, so the text it writes is what
  // the seed derivation actually sees on the same pass.
  it('preserves the whole multi-line request, so a url on line one survives', async () => {
    const task = {}
    await captureOperatorRequest(task, {}, { env: env(join(dir, 'request.txt')), io: silent })
    expect(task.raw_user_request_text).toContain('atlassian.net/wiki')
    expect(task.raw_user_request_text.split('\n')).toHaveLength(2)
  })
})

// A capture gap must never be a pipeline fault. The run's job is to build a QA
// plan; refusing to start because an observability sidecar was unreadable would
// make the instrumentation the thing that breaks runs.
describe('captureOperatorRequest — a gap is reported, never thrown', () => {
  it.each([
    ['no env var is set', {}],
    ['the file does not exist', env(join('/nonexistent', 'request.txt'))],
    ['the path is a directory', env(join(tmpdir(), 'a-directory'))],
    ['the env var is whitespace', env('   ')],
  ])('%s — leaves task and run untouched and says why', async (_label, envVars) => {
    const task = { feature_id: 'BCIN-8194' }
    const run = { run_key: 'abc' }
    const result = await captureOperatorRequest(task, run, { env: envVars, io: silent })
    expect(result.captured).toBe(false)
    expect(result.reason).toBeTruthy()
    expect(task).toEqual({ feature_id: 'BCIN-8194' })
    expect(run).toEqual({ run_key: 'abc' })
  })

  it('treats a whitespace-only file as no capture rather than an empty request', async () => {
    const task = {}
    const result = await captureOperatorRequest(task, {}, { env: env(join(dir, 'empty.txt')), io: silent })
    expect(result.captured).toBe(false)
    expect(task).not.toHaveProperty('raw_user_request_text')
  })

  it('names the path and the errno so an operator can fix the typo', async () => {
    const missing = join(dir, 'typo.txt')
    const result = await captureOperatorRequest({}, {}, { env: env(missing), io: silent })
    expect(result.reason).toContain(missing)
    expect(result.reason).toContain('ENOENT')
  })
})

describe('captureOperatorRequest — a resume', () => {
  it('does not re-capture the same request, so captured_at stays the run’s start', async () => {
    const task = {}
    const run = {}
    await captureOperatorRequest(task, run, { env: env(join(dir, 'request.txt')), io: silent })
    const firstCapture = run.operator_request.captured_at

    const second = await captureOperatorRequest(task, run, { env: env(join(dir, 'request.txt')), io: silent })
    expect(second.captured).toBe(false)
    expect(run.operator_request.captured_at).toBe(firstCapture)
    expect(run.operator_request.amendments).toEqual([])
  })

  it('records a DIFFERENT later request as an amendment without re-routing the run', async () => {
    const task = {}
    const run = {}
    await captureOperatorRequest(task, run, { env: env(join(dir, 'request.txt')), io: silent })

    const amended = join(dir, 'amended.txt')
    writeFileSync(amended, 'actually, also cover BCIN-9999', 'utf8')
    await captureOperatorRequest(task, run, { env: env(amended), io: silent })

    expect(task.raw_user_request_text).toBe(REQUEST)
    expect(run.operator_request.text).toBe(REQUEST)
    expect(run.operator_request.amendments).toHaveLength(1)
    expect(run.operator_request.amendments[0].text).toBe('actually, also cover BCIN-9999')
  })
})

describe('captureOperatorRequest — operator checks fail closed', () => {
  it('halts with OPERATOR_CHECKS_WRITE_FAILED (exit 15) when the checks file cannot be written', async () => {
    const runDir = join(dir, 'run-is-a-file')
    writeFileSync(runDir, 'not a directory', 'utf8')
    const err = await captureOperatorRequest({}, {}, { env: env(join(dir, 'request.txt')), io: silent, runDir, featureId: 'BCIN-1' }).catch((e) => e)
    expect(err).toBeInstanceOf(Error)
    expect(err.code).toBe(OPERATOR_CHECKS_WRITE_FAILED_EXIT)
    expect(OPERATOR_CHECKS_WRITE_FAILED_EXIT).toBe(15)
    expect(err.message).toMatch(/^OPERATOR_CHECKS_WRITE_FAILED: could not write .*operator_checks_BCIN-1\.json/)
  })
})

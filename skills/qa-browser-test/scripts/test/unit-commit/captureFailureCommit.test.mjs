import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collectCaptureFailure } from '../../lib/unit-commit/captureFailureCommit.mjs'

const fixtures = []

async function scratchFixture() {
  const scratchDir = await mkdtemp(join(tmpdir(), 'qbt-capture-failure-'))
  fixtures.push(scratchDir)
  return scratchDir
}

async function writeValidFailurePair(scratchDir) {
  await writeFile(join(scratchDir, 'finding.json.rejected'), '{broken', 'utf8')
  await writeFile(join(scratchDir, 'finding.json.out'), JSON.stringify({
    ok: false, error_code: 'MALFORMED_JSON', message: 'payload is not valid JSON',
  }), 'utf8')
}

function ioError(code) {
  return Object.assign(new Error(`fixture ${code}`), { code })
}

afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('collectCaptureFailure', () => {
  it('retains a nested-selector rejected payload without changing the unit verdict', async () => {
    const scratchDir = await scratchFixture()
    const rejectedPath = join(scratchDir, 'finding.json.rejected')
    const outputPath = join(scratchDir, 'finding.json.out')
    const malformedPayload = '{"snippet":"div[id="mstr-vi"] .More"}'
    const cliFailure = {
      ok: false,
      error_code: 'MALFORMED_JSON',
      message: 'payload is not valid JSON at position 22 (line 1 column 23)',
    }
    await writeFile(rejectedPath, malformedPayload, 'utf8')
    await writeFile(outputPath, `${JSON.stringify(cliFailure)}\n`, 'utf8')
    const result = { scenario_id: 'scenario-16', status: 'fail', errors: [{ code: 'UI_CONTROL_ABSENT' }] }

    const collected = await collectCaptureFailure({ scratchDir, result })

    expect(collected.status).toBe('fail')
    expect(collected.errors).toEqual(result.errors)
    expect(collected.capture_failures).toEqual([{
      error_code: 'MALFORMED_JSON',
      message: cliFailure.message,
      payload: { path: rejectedPath, content: malformedPayload },
      evidence: { path: outputPath, content: cliFailure },
    }])
  })

  it('projects a MALFORMED_JSON transcript and its rejected payload onto the result', async () => {
    const scratchDir = await scratchFixture()
    const rejectedPath = join(scratchDir, 'finding.json.rejected')
    const outputPath = join(scratchDir, 'finding.json.out')
    const malformedPayload = '{"finding":"Pause is "not" present"}'
    const cliFailure = {
      ok: false,
      error_code: 'MALFORMED_JSON',
      message: 'payload is not valid JSON',
    }
    await writeFile(rejectedPath, malformedPayload, 'utf8')
    await writeFile(outputPath, `${JSON.stringify(cliFailure)}\n`, 'utf8')

    const result = { scenario_id: 'scenario-02', status: 'pass', observations: [] }
    const collected = await collectCaptureFailure({ scratchDir, result })

    expect(collected).toEqual({
      ...result,
      capture_failures: [{
        error_code: 'MALFORMED_JSON',
        message: 'payload is not valid JSON',
        payload: { path: rejectedPath, content: malformedPayload },
        evidence: { path: outputPath, content: cliFailure },
      }],
    })
  })

  it('does not alter status or mutate a result that already has capture evidence', async () => {
    const scratchDir = await scratchFixture()
    await writeFile(join(scratchDir, 'finding.json.rejected'), '{broken', 'utf8')
    await writeFile(join(scratchDir, 'finding.json.out'), JSON.stringify({
      ok: false, error_code: 'MALFORMED_JSON', message: 'payload is not valid JSON',
    }), 'utf8')
    const priorFailure = { error_code: 'RUN_NOT_ACTIVE' }
    const result = {
      scenario_id: 'scenario-02',
      status: 'fail',
      errors: [{ code: 'UI_CONTROL_ABSENT' }],
      capture_failures: [priorFailure],
    }
    const snapshot = structuredClone(result)

    const collected = await collectCaptureFailure({ scratchDir, result })

    expect(result).toEqual(snapshot)
    expect(collected.status).toBe('fail')
    expect(collected.errors).toBe(result.errors)
    expect(collected.capture_failures[0]).toBe(priorFailure)
    expect(collected.capture_failures).toHaveLength(2)
  })

  it('returns the result unchanged when capture artifacts are missing or incomplete', async () => {
    const missingScratchDir = await scratchFixture()
    const incompleteScratchDir = await scratchFixture()
    await writeFile(join(incompleteScratchDir, 'finding.json.out'), JSON.stringify({
      ok: false, error_code: 'MALFORMED_JSON', message: 'payload is not valid JSON',
    }), 'utf8')
    const result = { scenario_id: 'scenario-02', status: 'pass' }

    await expect(collectCaptureFailure({ scratchDir: missingScratchDir, result })).resolves.toBe(result)
    await expect(collectCaptureFailure({ scratchDir: incompleteScratchDir, result })).resolves.toBe(result)
  })

  it('returns the result unchanged when the capture directory cannot be read', async () => {
    const scratchDir = await scratchFixture()
    await writeValidFailurePair(scratchDir)
    const result = { scenario_id: 'scenario-02', status: 'pass' }
    const artifactIo = { readdir: async () => { throw ioError('EACCES') } }

    await expect(collectCaptureFailure({ scratchDir, result }, artifactIo)).resolves.toBe(result)
    expect(result).toEqual({ scenario_id: 'scenario-02', status: 'pass' })
  })

  it('returns the result unchanged when one capture-pair artifact is unreadable', async () => {
    const scratchDir = await scratchFixture()
    await writeValidFailurePair(scratchDir)
    const result = { scenario_id: 'scenario-02', status: 'pass' }
    const artifactIo = {
      readFile: async (path, ...args) => {
        if (path.endsWith('.rejected')) throw ioError('EISDIR')
        return readFile(path, ...args)
      },
    }

    await expect(collectCaptureFailure({ scratchDir, result }, artifactIo)).resolves.toBe(result)
    expect(result).toEqual({ scenario_id: 'scenario-02', status: 'pass' })
  })

  it('ignores a successful capture transcript', async () => {
    const scratchDir = await scratchFixture()
    await writeFile(join(scratchDir, 'finding.json.rejected'), '{"finding":"old"}', 'utf8')
    await writeFile(join(scratchDir, 'finding.json.out'), JSON.stringify({ ok: true, stored: true }), 'utf8')
    const result = { scenario_id: 'scenario-02', status: 'pass' }

    await expect(collectCaptureFailure({ scratchDir, result })).resolves.toBe(result)
  })

  it('is idempotent when the same attempt is committed again', async () => {
    const scratchDir = await scratchFixture()
    const rejectedPath = join(scratchDir, 'finding.json.rejected')
    const outputPath = join(scratchDir, 'finding.json.out')
    await writeFile(rejectedPath, '{broken', 'utf8')
    await writeFile(outputPath, JSON.stringify({
      ok: false, error_code: 'MALFORMED_JSON', message: 'payload is not valid JSON',
    }), 'utf8')
    const existing = {
      error_code: 'MALFORMED_JSON',
      message: 'payload is not valid JSON',
      payload: { path: rejectedPath, content: '{broken' },
      evidence: {
        path: outputPath,
        content: { ok: false, error_code: 'MALFORMED_JSON', message: 'payload is not valid JSON' },
      },
    }
    const result = { status: 'pass', capture_failures: [existing] }

    await expect(collectCaptureFailure({ scratchDir, result })).resolves.toBe(result)
  })

  it('collects every append-only failure pair across repeated captures and ignores a later success', async () => {
    const scratchDir = await scratchFixture()
    await writeFile(join(scratchDir, 'finding.json.capture-1.rejected'), '{first broken}', 'utf8')
    await writeFile(join(scratchDir, 'finding.json.capture-1.out'), JSON.stringify({
      ok: false, error_code: 'MALFORMED_JSON', message: 'first payload is not valid JSON',
    }), 'utf8')
    await writeFile(join(scratchDir, 'finding.json.capture-2.out'), JSON.stringify({
      ok: true, stored: true,
    }), 'utf8')
    await writeFile(join(scratchDir, 'finding.json.capture-3.rejected'), '{third broken}', 'utf8')
    await writeFile(join(scratchDir, 'finding.json.capture-3.out'), JSON.stringify({
      ok: false, error_code: 'MISSING_REQUIRED_FIELD', message: 'why is required',
    }), 'utf8')
    const result = { scenario_id: 'scenario-02', status: 'pass' }

    const collected = await collectCaptureFailure({ scratchDir, result })
    const recommitted = await collectCaptureFailure({ scratchDir, result: collected })

    expect(collected.status).toBe('pass')
    expect(collected.capture_failures.map((failure) => failure.error_code)).toEqual([
      'MALFORMED_JSON', 'MISSING_REQUIRED_FIELD',
    ])
    expect(collected.capture_failures.map((failure) => failure.payload.path)).toEqual([
      join(scratchDir, 'finding.json.capture-1.rejected'),
      join(scratchDir, 'finding.json.capture-3.rejected'),
    ])
    expect(recommitted).toBe(collected)
  })
})

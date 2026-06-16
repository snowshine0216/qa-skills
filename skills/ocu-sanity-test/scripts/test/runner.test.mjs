import { describe, it, expect, vi } from 'vitest'
import { executeStep } from '../lib/runner.mjs'
import { createRunState } from '../lib/state.mjs'

const baseCtx = () => ({
  state: createRunState(new Date(2026, 5, 3, 14, 30)),
  part: 'part1',
  runDir: '/tmp/run',
  handlers: {},
  // injected boundary
  runCommand: vi.fn(() => ({ status: 0, stdout: 'Flight Cancelled', stderr: '' })),
})

describe('executeStep', () => {
  it('runs a declarative click and returns ok', async () => {
    const ctx = baseCtx()
    const r = await executeStep({ id: 'p1-s10', action: 'click', target: { role: 'button', name: 'Create New' } }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.runCommand).toHaveBeenCalledWith(['find', 'role', 'button', 'click', '--name', 'Create New'], { cwd: '/tmp/run' })
  })

  it('fails when agent-browser exits non-zero', async () => {
    const ctx = baseCtx()
    ctx.runCommand = vi.fn(() => ({ status: 1, stdout: '', stderr: 'element not found' }))
    const r = await executeStep({ id: 'p1-s10', action: 'click', target: { text: 'Nope' } }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toContain('element not found')
  })

  it('evaluates a text assert against command stdout', async () => {
    const ctx = baseCtx()
    const r = await executeStep(
      { id: 'p1-s09', action: 'click', target: { text: 'Generate' }, assert: { textPresent: 'Cancelled' } },
      ctx,
    )
    expect(r.status).toBe('ok')
  })

  it('marks fail when the assert is not satisfied', async () => {
    const ctx = baseCtx()
    const r = await executeStep(
      { id: 'p1-s09', action: 'click', target: { text: 'Generate' }, assert: { textPresent: 'Missing' } },
      ctx,
    )
    expect(r.status).toBe('fail')
  })

  it('dispatches a handler step', async () => {
    const ctx = baseCtx()
    ctx.handlers = { importAirlineSampleData: vi.fn(async () => ({ status: 'ok' })) }
    const r = await executeStep({ id: 'p1-s14', handler: 'importAirlineSampleData', args: { sample: 'Airline Sample Data' } }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.handlers.importAirlineSampleData).toHaveBeenCalled()
  })

  it('resolves $vars before running', async () => {
    const ctx = baseCtx()
    await executeStep({ id: 'p1-s20', action: 'fill', target: { label: 'Name' }, value: '$D01' }, ctx)
    expect(ctx.runCommand).toHaveBeenCalledWith(['find', 'label', 'Name', 'fill', 'D01_Lizhu_0603_1430'], { cwd: '/tmp/run' })
  })

  it('fails a handler step with downloadExists assert when no download is returned', async () => {
    const ctx = baseCtx()
    ctx.handlers = { verifyExport: vi.fn(async () => ({ status: 'ok' })) }
    const r = await executeStep(
      { id: 'p1-s24', handler: 'verifyExport', args: {}, assert: { downloadExists: true } },
      ctx,
    )
    expect(r.status).toBe('fail')
  })

  it('passes a handler step with downloadExists assert when the handler returns a download', async () => {
    const ctx = baseCtx()
    ctx.handlers = { verifyExport: vi.fn(async () => ({ status: 'ok', download: { size: 2048 } })) }
    const r = await executeStep(
      { id: 'p1-s24', handler: 'verifyExport', args: {}, assert: { downloadExists: true } },
      ctx,
    )
    expect(r.status).toBe('ok')
  })

  it('evaluates a textPresent assert on a handler step against returned text (ok)', async () => {
    const ctx = baseCtx()
    ctx.handlers = { addAutoNarratives: vi.fn(async () => ({ status: 'ok', text: 'trend for each airline' })) }
    const r = await executeStep(
      { id: 'p1-s13', handler: 'addAutoNarratives', args: {}, assert: { textPresent: 'airline' } },
      ctx,
    )
    expect(r.status).toBe('ok')
  })

  it('evaluates a textPresent assert on a handler step against returned text (fail)', async () => {
    const ctx = baseCtx()
    ctx.handlers = { addAutoNarratives: vi.fn(async () => ({ status: 'ok', text: 'nothing relevant' })) }
    const r = await executeStep(
      { id: 'p1-s13', handler: 'addAutoNarratives', args: {}, assert: { textPresent: 'airline' } },
      ctx,
    )
    expect(r.status).toBe('fail')
  })

  it('emits a screenshot command for a declarative step with a screenshot field', async () => {
    const ctx = baseCtx()
    const r = await executeStep(
      { id: 'p1-s01', action: 'open', value: 'http://x', screenshot: 'p1-01.png' },
      ctx,
    )
    expect(r.status).toBe('ok')
    expect(r.screenshot).toBe('p1-01.png')
    expect(ctx.runCommand).toHaveBeenCalledWith(
      ['screenshot', '/tmp/run/parts/part1/screenshots/p1-01.png'],
      { cwd: '/tmp/run' },
    )
  })

  it('emits a screenshot command for a handler step with a screenshot field', async () => {
    const ctx = baseCtx()
    ctx.handlers = { importAirlineSampleData: vi.fn(async () => ({ status: 'ok' })) }
    const r = await executeStep(
      { id: 'p1-s10', handler: 'importAirlineSampleData', args: {}, screenshot: 'p1-10.png' },
      ctx,
    )
    expect(r.status).toBe('ok')
    expect(r.screenshot).toBe('p1-10.png')
    expect(ctx.runCommand).toHaveBeenCalledWith(
      ['screenshot', '/tmp/run/parts/part1/screenshots/p1-10.png'],
      { cwd: '/tmp/run' },
    )
  })
})

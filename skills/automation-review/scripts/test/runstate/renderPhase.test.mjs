import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { renderPhase } from '../../lib/runstate/renderPhase.mjs'
import { PNG_1X1, shotCase } from '../render/fixtures/shots.mjs'

describe('renderPhase (I/O edge)', () => {
  it('reads the cases\' Spectre images from the run folder and passes them to the pure render', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'render-phase-'))
    mkdirSync(join(runDir, 'evidence/TC3001/spectre'), { recursive: true })
    writeFileSync(join(runDir, 'evidence/TC3001/spectre/baseline.png'), PNG_1X1)
    const seen = []
    const renderRun = (input) => { seen.push(input); return { ok: false, errors: ['stop here'] } }
    const ctx = { profile: {}, runDir, clock: () => new Date('2026-11-18T05:00:00Z'), renderRun }
    const out = await renderPhase(ctx, { errors: [] }, { snapshots: [], cases: [shotCase()] })
    expect(out.renderErrors).toEqual(['stop here'])
    expect(Object.keys(seen[0].images)).toEqual(['evidence/TC3001/spectre/baseline.png'])
    expect(seen[0].images['evidence/TC3001/spectre/baseline.png']).toEqual(PNG_1X1)
  })

  it('re-render (T18): passes the hand notices on and moves hand-done → re-rendered', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'render-phase-'))
    const seen = []
    const renderRun = (input) => { seen.push(input); return { ok: true, html: '<html></html>\n', summary: { counts: {}, quality: {} }, cards: [] } }
    const ctx = { profile: {}, runDir, clock: () => new Date('2026-11-19T05:00:00Z'), renderRun }
    const run = { runId: 'synth:2026-11-18', state: 'hand-done', history: [], phases: [], errors: [] }
    const out = await renderPhase(ctx, run, { snapshots: [], cases: [], handNotices: ['n'], to: 're-rendered' })
    expect(seen[0].handNotices).toEqual(['n'])
    expect(out.run.state).toBe('re-rendered')
    expect(out.run.phases.at(-1).name).toBe('render')
  })
})

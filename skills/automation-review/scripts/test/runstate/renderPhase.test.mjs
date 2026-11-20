import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { renderPhase } from '../../lib/runstate/renderPhase.mjs'
import { PNG_1X1, shotCase } from '../render/fixtures/shots.mjs'
import { approval, decidedCase } from '../handoff/fixtures.mjs'

describe('renderPhase (I/O edge)', () => {
  it('reads the cases\' Spectre images from the run folder and passes them to the pure render', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'render-phase-'))
    mkdirSync(join(runDir, 'evidence/TC3001/spectre'), { recursive: true })
    writeFileSync(join(runDir, 'evidence/TC3001/spectre/baseline.png'), PNG_1X1)
    const seen = []
    const renderRun = (input) => { seen.push(input); return { ok: false, errors: ['stop here'] } }
    const ctx = { profile: {}, runDir, dataRoot: runDir, clock: () => new Date('2026-11-18T05:00:00Z'), renderRun }
    const out = await renderPhase(ctx, { errors: [] }, { snapshots: [], cases: [shotCase()] })
    expect(out.renderErrors).toEqual(['stop here'])
    expect(Object.keys(seen[0].images)).toEqual(['evidence/TC3001/spectre/baseline.png'])
    expect(seen[0].images['evidence/TC3001/spectre/baseline.png']).toEqual(PNG_1X1)
  })

  it('re-render (T18): passes the hand notices on and moves hand-done → re-rendered', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'render-phase-'))
    const seen = []
    const renderRun = (input) => { seen.push(input); return { ok: true, html: '<html></html>\n', summary: { counts: {}, quality: {} }, cards: [] } }
    const ctx = { profile: {}, runDir, dataRoot: runDir, clock: () => new Date('2026-11-19T05:00:00Z'), renderRun }
    const run = { runId: 'synth:2026-11-18', state: 'hand-done', history: [], phases: [], errors: [] }
    const out = await renderPhase(ctx, run, { snapshots: [], cases: [], handNotices: ['n'], to: 're-rendered' })
    expect(seen[0].handNotices).toEqual(['n'])
    expect(out.run.state).toBe('re-rendered')
    expect(out.run.phases.at(-1).name).toBe('render')
  })

  it('passes the action inputs and the run folder (relative to the data root) to the render (SPEC-actions F3)', async () => {
    const dataRoot = mkdtempSync(join(tmpdir(), 'render-phase-root-'))
    const runDir = join(dataRoot, 'output/automation-review/synth/2026-11-18')
    const kase = decidedCase()
    mkdirSync(join(dataRoot, 'output/automation-review/registry'), { recursive: true })
    mkdirSync(join(runDir, 'hand/rep'), { recursive: true })
    writeFileSync(join(dataRoot, 'output/automation-review/registry/approvals.jsonl'), `${JSON.stringify(approval(kase.caseId, 'jira'))}\n`)
    writeFileSync(join(runDir, 'hand/rep/REPRO.md'), '# steps')
    const seen = []
    const renderRun = (input) => { seen.push(input); return { ok: false, errors: ['stop here'] } }
    const ctx = { profile: {}, runDir, dataRoot, clock: () => new Date('2026-11-18T05:00:00Z'), renderRun }
    const run = { errors: [], hand: { results: [{ caseId: kase.caseId, slug: 'rep', siblings: [] }] } }
    await renderPhase(ctx, run, { snapshots: [], cases: [kase] })
    expect(seen[0].runFolder).toBe('output/automation-review/synth/2026-11-18')
    expect(seen[0].actionInputs.approvals.map((a) => a.for)).toEqual(['jira'])
    expect(seen[0].actionInputs.repro).toEqual({ [kase.caseKey]: 'hand/rep/REPRO.md' })
    expect(seen[0].actionInputs.results).toEqual({ [kase.caseId]: { jira: null, fix: null } })
  })

  it('an unreadable outcomes.jsonl still renders, with the warning in the render report (SPEC-actions F3)', async () => {
    const dataRoot = mkdtempSync(join(tmpdir(), 'render-phase-root-'))
    const runDir = join(dataRoot, 'output/automation-review/synth/2026-11-18')
    mkdirSync(join(dataRoot, 'output/automation-review/registry'), { recursive: true })
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(dataRoot, 'output/automation-review/registry/outcomes.jsonl'), 'not json\n')
    const seen = []
    const renderRun = (input) => { seen.push(input); return { ok: true, html: '<html></html>\n', summary: { counts: {}, quality: {} }, cards: [] } }
    const ctx = { profile: {}, runDir, dataRoot, clock: () => new Date('2026-11-19T05:00:00Z'), renderRun }
    const run = { runId: 'synth:2026-11-18', state: 'hand-done', history: [], phases: [], errors: [] }
    const out = await renderPhase(ctx, run, { snapshots: [], cases: [], to: 're-rendered' })
    expect(seen[0].actionInputs.warnings).toEqual([expect.stringMatching(/^outcomes\.jsonl unreadable/)])
    expect(out.render.warnings).toEqual(seen[0].actionInputs.warnings)
  })

  it('to: null re-renders in place: the state and phases stay (approve, SPEC-actions F3)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'render-phase-'))
    const renderRun = () => ({ ok: true, html: '<html></html>\n', summary: { counts: {}, quality: {} }, cards: [] })
    const ctx = { profile: {}, runDir, dataRoot: runDir, clock: () => new Date('2026-11-19T05:00:00Z'), renderRun }
    const run = { runId: 'synth:2026-11-18', state: 'handed-off', history: [], phases: [], errors: [] }
    const out = await renderPhase(ctx, run, { snapshots: [], cases: [], to: null })
    expect(out.run).toBe(run)
    expect(out.render.action).toBe('written')
  })
})

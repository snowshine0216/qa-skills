// The phase ledger's row layout, exercised against the real page.
//
// Three defects shipped together and all three were visible on one screenshot of
// a qa-browser-test run:
//
//   1. `.ph-hd` declared FIVE grid tracks while phaseRow appended SIX children,
//      so the sixth — the ✎ annotate button — wrapped into an implicit second
//      row under every phase.
//   2. The name and stage tracks were fixed at 52px and 92px. They fit
//      qa-plan-orchestrator's `P4a` / `phase4a`; `dependency_classification` is
//      24 characters, overflowed its track, and painted over the cell beside it.
//   3. viewModel falls back to `label: stage.stage`, so a skill with no phase
//      notes printed every row's identity twice — `init  ● init  closed`.
//
// Testing the page rather than a extracted helper is deliberate: (1) is an
// agreement between a CSS declaration and a DOM builder, and nothing smaller than
// the two together can hold it. jsdom does no layout, so this asserts the
// STRUCTURAL invariants that produced the visual break, not pixel positions —
// the pixels are checked by screenshot on a real run.
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createDashboardWindow } from './dashboardHarness.mjs'

const LEDGER_CSS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'static', 'styles', 'ledger.css')

const phase = (overrides = {}) => ({
  stage: 'init',
  gate: 'init',
  label: 'init',
  note: null,
  disposition: 'closed_clean',
  disposition_label: 'closed',
  not_run_reason: null,
  recovery: null,
  attempts: [],
  steps: [],
  llm_calls: [],
  prompts: [],
  invocation: null,
  outstanding: [],
  outstanding_count: 0,
  artifacts: { in: [], out: [] },
  totals: { attempts: 1, errors_recorded: 0, gate_failures: 0 },
  ...overrides,
})

let window

beforeAll(() => {
  window = createDashboardWindow().window
})

// The grid track list, read out of the page's own stylesheet rather than
// hardcoded — the point is that the two agree, so neither side may be restated.
function headerTracks() {
  const css = readFileSync(LEDGER_CSS, 'utf8')
  const rule = css.match(/\.ph-hd\{[^}]*grid-template-columns:([^;}]+)/)
  expect(rule, '.ph-hd must declare grid-template-columns').toBeTruthy()
  return rule[1].trim().split(/\s+/)
}

describe('phase ledger row', () => {
  it('appends exactly as many header cells as the stylesheet declares tracks', () => {
    const row = window.phaseRow({ run_id: 'r', feature: 'F', skill: 'qa-browser-test' }, phase())
    const header = row.querySelector('.ph-hd')
    expect(header.children).toHaveLength(headerTracks().length)
  })

  it('keeps the annotate button inside the declared tracks, not on a wrapped row', () => {
    const row = window.phaseRow({ run_id: 'r' }, phase())
    const header = row.querySelector('.ph-hd')
    const annotate = header.querySelector('.annotate')
    expect(annotate).toBeTruthy()
    // Grid places children into tracks in order and starts an implicit row once
    // they run out, so the ✎ escapes precisely when its 1-based position exceeds
    // the declared track count. That is the arithmetic that put it under the row.
    expect([...header.children].indexOf(annotate) + 1).toBeLessThanOrEqual(headerTracks().length)
  })

  // The cell STAYS — grid fills tracks in order, so omitting it would slide the
  // stage id into the label's track and misalign this row against every other.
  // It renders empty instead, and applyLedgerTracks collapses the track to 0.
  it('renders the identity once when the label is only a fallback to the stage id', () => {
    const row = window.phaseRow({ run_id: 'r' }, phase({ stage: 'init', label: 'init' }))
    const header = row.querySelector('.ph-hd')
    expect(header.querySelector('.nm').textContent).toBe('')
    expect(header.querySelector('.stg').textContent).toContain('init')
    // One 'init' on the row, not two.
    expect(header.textContent.match(/init/g)).toHaveLength(1)
  })

  it('renders both when a legend gives the stage a label of its own', () => {
    const row = window.phaseRow({ run_id: 'r' }, phase({ stage: 'dependency_classification', label: 'S2' }))
    const header = row.querySelector('.ph-hd')
    expect(header.querySelector('.nm').textContent).toBe('S2')
    expect(header.querySelector('.stg').textContent).toContain('dependency_classification')
  })

  it('sizes no header track in fixed px, so a long stage id cannot overflow one', () => {
    for (const track of headerTracks()) {
      // 16px for the caret is the one fixed track: a ▶ glyph has no variable
      // content to overflow with.
      if (track === '16px') continue
      expect(track, `track ${track}`).not.toMatch(/^\d+px$/)
    }
  })

  it('bounds the ledger to its card and gives oversized content a scroll fallback', () => {
    const css = readFileSync(LEDGER_CSS, 'utf8')
    expect(css).toMatch(/\.grid2>div\{[^}]*min-width:0/)
    expect(css).toMatch(/\.phase-ledger-card\{[^}]*max-width:100%[^}]*overflow:hidden/)
    expect(css).toMatch(/#phases\{[^}]*max-width:100%[^}]*overflow-x:auto/)
  })

  it('moves the disposition onto a full-width line on narrow screens', () => {
    const css = readFileSync(LEDGER_CSS, 'utf8')
    expect(css).toMatch(/@media\(max-width:600px\)\{[\s\S]*?\.ph-hd\{[^}]*grid-template-areas:[^}]*said said said/)
    expect(css).toMatch(/@media\(max-width:600px\)\{[\s\S]*?\.ph-hd \.said\{grid-area:said/)
  })

  it('moves chips off the identity row on narrow screens so stage ids keep usable width', () => {
    const css = readFileSync(LEDGER_CSS, 'utf8')
    const mobile = css.match(/@media\(max-width:600px\)\{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(mobile).toMatch(/grid-template-columns:auto 16px auto minmax\(0,1fr\)/)
    expect(mobile).toMatch(/grid-template-areas:[^;}]*"annotate caret nm stg"[^;}]*"\. chips chips chips"/)
    expect(mobile).toMatch(/\.ph-hd \.chips\{grid-area:chips;justify-content:flex-start/)
  })
})

// The two tracks are sized from the ledger's own widest values, because each
// `.ph` is its own grid: content-sized tracks would let every row align
// differently, and a ragged ledger is its own kind of unreadable. The container
// therefore carries the shared widths and every row inherits them.
//
// `applyLedgerTracks` is reached as a window property because it is a function
// DECLARATION — unlike the page's top-level `const state`, which stays in the
// script's lexical scope. So this needs no eval and no test-only export.
describe('applyLedgerTracks', () => {
  const apply = (phases) => {
    const box = window.document.createElement('div')
    window.applyLedgerTracks(box, phases)
    return (property) => Number(box.style.getPropertyValue(property).replace('ch', ''))
  }

  it('caps the stage track so unusually long ids wrap inside the bounded ledger', () => {
    const width = apply([phase({ stage: 'init', label: 'S1' }), phase({ stage: 'dependency_classification', label: 'S2' })])
    expect(width('--ph-stg')).toBeGreaterThanOrEqual(12)
    expect(width('--ph-stg')).toBeLessThan('dependency_classification'.length)
  })

  it('widens the label track to fit the longest label in the ledger', () => {
    const width = apply([phase({ stage: 'init', label: 'S1' }), phase({ stage: 'repro_report', label: 'PC1' })])
    expect(width('--ph-nm')).toBeGreaterThanOrEqual('PC1'.length)
  })

  // A label identical to its stage id is not rendered at all, so it must not
  // reserve a track either — that empty column is what left `init  ● init` looking
  // like two separate facts.
  it('reserves no label track when every label is only a stage-id fallback', () => {
    const width = apply([phase({ stage: 'init', label: 'init' }), phase({ stage: 'review', label: 'review' })])
    expect(width('--ph-nm')).toBe(0)
  })

  // Math.max of nothing is -Infinity, and `--ph-stg: -Infinitych` invalidates the
  // declaration outright — collapsing the grid rather than merely mis-sizing it.
  it('emits a usable stage track for an empty ledger', () => {
    const width = apply([])
    expect(width('--ph-stg')).toBeGreaterThan(0)
    expect(Number.isFinite(width('--ph-nm'))).toBe(true)
  })
})

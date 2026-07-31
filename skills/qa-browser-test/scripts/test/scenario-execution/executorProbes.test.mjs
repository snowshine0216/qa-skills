// skills/qa-browser-test/scripts/test/executorProbes.test.mjs
import { describe, it, expect } from 'vitest'
import * as executorProbes from '../../lib/scenario-execution/executorProbes.mjs'
import { renderC3ReadLoopBlock, renderC2ProbesBlock, renderInvariantAssertionsBlock } from '../../lib/scenario-execution/executorProbes.mjs'

describe('renderC3ReadLoopBlock', () => {
  it('instructs a ts watermark -> act -> read console+network with ts>watermark via page.on (no --clear)', () => {
    const block = renderC3ReadLoopBlock()
    expect(block).toMatch(/watermark/i)
    expect(block).toMatch(/page\.on/)
    expect(block).toMatch(/console/i)
    expect(block).toMatch(/network/i)
    // The verified reality: there is no console/network --clear; watermark only.
    expect(block).toMatch(/no .*--clear|watermark only/i)
  })
})

describe('renderC2ProbesBlock', () => {
  it('describes undo/redo-then-assert-restore, residual sweep, and config-dialog survival', () => {
    const block = renderC2ProbesBlock({
      undoRedo: true,
      residualSweep: true,
      configDialog: true,
    })
    expect(block).toMatch(/undo/i)
    expect(block).toMatch(/redo/i)
    expect(block).toMatch(/residual/i)
    expect(block).toMatch(/config/i)
    // The known-gaps split: keep affordance suppression, remove the global confirm-and-STOP.
    expect(block).toMatch(/affordance/i)
  })

  it.each([
    [{ undoRedo: true }, /undo/i, [/residual/i, /config-dialog/i]],
    [{ residualSweep: true }, /residual/i, [/undo/i, /config-dialog/i]],
    [{ configDialog: true }, /config-dialog/i, [/undo/i, /residual/i]],
  ])('renders only the independently selected probe', (selection, included, excluded) => {
    const block = renderC2ProbesBlock(selection)
    expect(block).toMatch(included)
    for (const pattern of excluded) expect(block).not.toMatch(pattern)
  })

  it('renders nothing when no probe applies', () => {
    expect(renderC2ProbesBlock({})).toBe('')
  })

  it('contains no feature-specific BCED defect ids or bare numbers from that feature', () => {
    const block = renderC2ProbesBlock({
      undoRedo: true,
      residualSweep: true,
      configDialog: true,
    })
    expect(block).not.toMatch(/\bBCED-\d+\b/)
    expect(block).not.toMatch(/\b(?:5987|5989|5988|5982)\b/)
  })
})

// The persistence probe and its `scenarioPersists` gate are retired with the `run.preflight`
// channel that decided whether to inject them — see ../../lib/browser-session/lanePreflight.mjs.
describe('retired persistence probe', () => {
  it('exports neither the probe block nor its scenario gate', () => {
    expect(executorProbes.renderPersistenceProbeBlock).toBeUndefined()
    expect(executorProbes.scenarioPersists).toBeUndefined()
  })
})

// ─────────────────────────────────────────────────────────────
// B4 — renderInvariantAssertionsBlock
// ─────────────────────────────────────────────────────────────
describe('renderInvariantAssertionsBlock', () => {
  const singleInv = [{ inv_id: 'abc', invariant_text: 'assoc parity', runtime_predicate: 'co_copied' }]

  it('contains the inv_id in the block', () => {
    expect(renderInvariantAssertionsBlock(singleInv)).toMatch(/abc/)
  })
  it('contains the invariant_text', () => {
    expect(renderInvariantAssertionsBlock(singleInv)).toMatch(/assoc parity/)
  })
  it('contains the runtime predicate name', () => {
    expect(renderInvariantAssertionsBlock(singleInv)).toMatch(/co_copied/)
  })
  it('mentions product-defect', () => {
    expect(renderInvariantAssertionsBlock(singleInv)).toMatch(/product[- ]defect/i)
  })
  it('instructs to assert only when the predicate holds', () => {
    const block = renderInvariantAssertionsBlock(singleInv)
    expect(block).toMatch(/predicate|holds|gate/i)
  })
  it('returns empty string for empty list', () => {
    expect(renderInvariantAssertionsBlock([])).toBe('')
  })
  it('returns empty string for undefined', () => {
    expect(renderInvariantAssertionsBlock(undefined)).toBe('')
  })
})

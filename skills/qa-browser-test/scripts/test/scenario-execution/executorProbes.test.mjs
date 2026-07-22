// skills/qa-browser-test/scripts/test/executorProbes.test.mjs
import { describe, it, expect } from 'vitest'
import { renderC3ReadLoopBlock, renderC2ProbesBlock, renderPersistenceProbeBlock, scenarioPersists, renderInvariantAssertionsBlock } from '../../lib/scenario-execution/executorProbes.mjs'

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
    const block = renderC2ProbesBlock()
    expect(block).toMatch(/undo/i)
    expect(block).toMatch(/redo/i)
    expect(block).toMatch(/residual/i)
    expect(block).toMatch(/config/i)
    // The known-gaps split: keep affordance suppression, remove the global confirm-and-STOP.
    expect(block).toMatch(/affordance/i)
  })
})

describe('renderPersistenceProbeBlock', () => {
  it('drives scratch Save-As -> direct-Save -> assert persist+dirty-clear -> delete -> reload canonical', () => {
    const b = renderPersistenceProbeBlock()
    expect(b).toMatch(/save[- ]as/i)
    expect(b).toMatch(/scratch/i)
    expect(b).toMatch(/direct[- ]save/i)
    expect(b).toMatch(/dirty/i)
    expect(b).toMatch(/File menu/i)              // direct-Save via File menu, not Ctrl+S
    expect(b).toMatch(/reload .*canonical|reload .*\/edit/i)
    expect(b).toMatch(/delete/i)                  // scratch is deleted
    expect(b).toMatch(/never .*canonical|do not save the canonical/i) // isolation invariant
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

describe('scenarioPersists', () => {
  it('true when a step action mentions a save', () => {
    expect(scenarioPersists({ steps: [{ action: 'Copy group to Chapter 7' }, { action: 'Save the dashboard' }] })).toBe(true)
  })
  it('false when no step mentions a save', () => {
    expect(scenarioPersists({ steps: [{ action: 'Duplicate the filter' }, { action: 'Inspect the copy' }] })).toBe(false)
  })
  it('is safe on a scenario with no steps', () => {
    expect(scenarioPersists({})).toBe(false)
    expect(scenarioPersists({ steps: [] })).toBe(false)
  })
})

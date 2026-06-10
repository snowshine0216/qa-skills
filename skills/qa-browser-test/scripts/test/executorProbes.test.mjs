// skills/qa-browser-test/scripts/test/executorProbes.test.mjs
import { describe, it, expect } from 'vitest'
import { renderC3ReadLoopBlock, renderC2ProbesBlock } from '../lib/executorProbes.mjs'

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

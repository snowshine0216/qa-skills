import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'
import { emitClarificationRound } from '../../lib/clarification/emitRound.mjs'
import { renderHaltMarkdown } from '../../lib/clarification/haltMarkdown.mjs'
import { overlaySpine, proposal } from './fixtures.mjs'

const temps = []

function runDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-clarification-halt-'))
  temps.push(dir)
  return dir
}

afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop(), { recursive: true, force: true })
})

function packetFor(proposals, extras = {}) {
  return buildClarificationPacket({
    featureId: 'WIDGET-1',
    askedAt: '2026-09-02T12:00:00Z',
    proposals,
    spine: overlaySpine(['compose']),
    featureType: 'enhancement',
    legacyReference: null,
    ...extras,
  }).packet
}

describe('renderHaltMarkdown', () => {
  it('names the original packet, includes the halt token, and points NEXT_ACTION at fill-then-resume', () => {
    const text = renderHaltMarkdown({
      packetPath: '/tmp/run/clarification/rounds/abc/clarification-packet.json',
      workbookPath: '/tmp/run/clarification/rounds/abc/clarification-workbook.xlsx',
      askedItemCount: 2,
    })
    expect(text).toContain('HALT_CLARIFICATION_UNRESOLVED')
    expect(text).toContain('/tmp/run/clarification/rounds/abc/clarification-packet.json')
    expect(text).toContain('/tmp/run/clarification/rounds/abc/clarification-workbook.xlsx')
    expect(text).toMatch(/NEXT_ACTION:/)
    expect(text).toMatch(/--resume/)
    expect(text.toLowerCase()).not.toMatch(/sequential chat/)
    expect(text.toLowerCase()).not.toMatch(/answer each question/)
    expect(text.toLowerCase()).not.toMatch(/ask the next question/)
  })

  it('uses --refine <featureId> when resumeVerb is refine', () => {
    const text = renderHaltMarkdown({
      packetPath: '/tmp/run/clarification/rounds/abc/clarification-packet.json',
      workbookPath: '/tmp/run/clarification/rounds/abc/clarification-workbook.xlsx',
      askedItemCount: 2,
      resumeVerb: 'refine',
      featureId: 'WIDGET-1',
    })
    expect(text).toContain('HALT_CLARIFICATION_UNRESOLVED')
    expect(text).toMatch(/NEXT_ACTION:/)
    expect(text).toMatch(/Fill the original named above/)
    expect(text).toMatch(/--refine WIDGET-1/)
    expect(text).not.toMatch(/--resume/)
  })

  it('omits a workbook path for inline transport', () => {
    const text = renderHaltMarkdown({
      packetPath: '/tmp/run/clarification/rounds/abc/clarification-packet.json',
      workbookPath: null,
      askedItemCount: 1,
    })
    expect(text).toContain('HALT_CLARIFICATION_UNRESOLVED')
    expect(text).toContain('/tmp/run/clarification/rounds/abc/clarification-packet.json')
    expect(text).not.toMatch(/clarification-workbook\.xlsx/)
  })
})

describe('emitted halt.md', () => {
  it('names the original packet and workbook for a two-item round', async () => {
    const dir = runDir()
    const packet = packetFor(
      [proposal({ proposed_closing_values: [] })],
      { spine: overlaySpine(['compose', 'consume']) },
    )
    const result = await emitClarificationRound({ runDir: dir, packet })
    const halt = readFileSync(result.halt_path, 'utf8')
    expect(halt).toContain('HALT_CLARIFICATION_UNRESOLVED')
    expect(halt).toContain(result.packet_path)
    expect(halt).toContain(result.workbook_path)
    expect(halt).toMatch(/NEXT_ACTION:/)
    expect(halt).toMatch(/--resume/)
    expect(halt.toLowerCase()).not.toMatch(/sequential/)
  })
})

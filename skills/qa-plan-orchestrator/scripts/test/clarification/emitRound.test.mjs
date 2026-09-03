import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'
import { packetDigest } from '../../lib/clarification/digest.mjs'
import { emitClarificationRound } from '../../lib/clarification/emitRound.mjs'
import { closedCoreProposals, overlaySpine, proposal } from './fixtures.mjs'

const ASKED_AT = '2026-09-02T12:00:00Z'
const EXECUTABLE = [
  'qa_plan_final.md',
  'qa_automation_requirements.json',
  'qa_execution_contract.json',
]

const temps = []

function runDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-clarification-emit-'))
  temps.push(dir)
  return dir
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

function packetFor(proposals, extras = {}) {
  return buildClarificationPacket({
    featureId: 'WIDGET-1',
    askedAt: ASKED_AT,
    proposals,
    spine: overlaySpine(['compose']),
    featureType: 'enhancement',
    legacyReference: null,
    ...extras,
  }).packet
}

afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop(), { recursive: true, force: true })
})

describe('emitClarificationRound', () => {
  it('writes nothing and proceeds when there are zero asked items', async () => {
    const dir = runDir()
    const packet = packetFor(closedCoreProposals())
    const result = await emitClarificationRound({ runDir: dir, packet })
    expect(result).toEqual({ proceed: true, transport: 'none' })
    expect(existsSync(join(dir, 'clarification'))).toBe(false)
    for (const name of EXECUTABLE) expect(existsSync(join(dir, name))).toBe(false)
  })

  it('projects one asked item inline with packet and halt, and no workbook', async () => {
    const dir = runDir()
    const packet = packetFor([proposal({ proposed_closing_values: [] })])
    const sha = packetDigest(packet)
    const result = await emitClarificationRound({ runDir: dir, packet })
    const roundDir = join(dir, 'clarification', 'rounds', sha)
    expect(result.proceed).toBe(false)
    expect(result.transport).toBe('inline')
    expect(result.packet_sha256).toBe(sha)
    expect(result.asked_item_count).toBe(1)
    expect(result.workbook_path).toBeNull()
    expect(existsSync(join(roundDir, 'clarification-packet.json'))).toBe(true)
    expect(existsSync(join(roundDir, 'clarification-workbook.xlsx'))).toBe(false)
    expect(existsSync(join(roundDir, 'halt.md'))).toBe(true)
    expect(JSON.parse(readFileSync(join(dir, 'clarification', 'outstanding.json'), 'utf8'))).toMatchObject({
      packet_sha256: sha,
      transport: 'inline',
      workbook_path: null,
      asked_item_count: 1,
    })
    expect(readdirSync(join(dir, 'clarification', 'rounds'))).toEqual([sha])
    for (const name of EXECUTABLE) expect(existsSync(join(dir, name))).toBe(false)
  })

  it('writes one create-once workbook under rounds/<packet_sha256>/ for two or more items', async () => {
    const dir = runDir()
    const packet = packetFor(
      [proposal({ proposed_closing_values: [] })],
      { spine: overlaySpine(['compose', 'consume']) },
    )
    expect(packet.items.length).toBeGreaterThanOrEqual(2)
    const sha = packetDigest(packet)
    const first = await emitClarificationRound({ runDir: dir, packet })
    const packetPath = join(dir, 'clarification', 'rounds', sha, 'clarification-packet.json')
    const workbookPath = join(dir, 'clarification', 'rounds', sha, 'clarification-workbook.xlsx')
    expect(first.proceed).toBe(false)
    expect(first.transport).toBe('workbook')
    expect(first.workbook_path).toBe(workbookPath)
    expect(existsSync(workbookPath)).toBe(true)
    const packetHash = sha256File(packetPath)
    const workbookHash = sha256File(workbookPath)
    writeFileSync(join(dir, 'clarification', 'outstanding.json'), '{"stale":true}\n')
    const second = await emitClarificationRound({ runDir: dir, packet })
    expect(second.packet_sha256).toBe(sha)
    expect(sha256File(packetPath)).toBe(packetHash)
    expect(sha256File(workbookPath)).toBe(workbookHash)
    expect(readdirSync(join(dir, 'clarification', 'rounds'))).toEqual([sha])
    for (const name of EXECUTABLE) expect(existsSync(join(dir, name))).toBe(false)
  })
})

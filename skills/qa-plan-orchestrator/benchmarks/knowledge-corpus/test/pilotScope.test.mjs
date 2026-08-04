import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { buildPilotModel } from '../lib/pilotBuilder.mjs'

const repoRoot = resolve(import.meta.dirname, '../../../../..')

describe('26.08 XMind-only pilot scope', () => {
  it('derives eight feature candidates from 30 XMind roots and nine explicit skips', async () => {
    const pilot = await buildPilotModel({ repoRoot, release: '26.08' })
    expect(pilot.dispositions).toHaveLength(17)
    expect(pilot.candidates).toHaveLength(8)
    expect(pilot.skips).toHaveLength(9)
    expect(pilot.candidates.reduce((total, candidate) => total + candidate.hierarchy.roots.length, 0)).toBe(30)
    expect(pilot.skips.every(item => item.skip_reason === 'no-xmind-source')).toBe(true)
    expect(pilot.candidates.map(item => item.case.case_id)).toEqual([
      'BCVE-6124', 'BCED-1804', 'BCVE-5671', 'BCVE-8235',
      'BCFR-4963', 'BCVE-6862', 'BCED-5432', 'BCDA-10101',
    ])
    expect(pilot.candidates.every(item => item.source.source_kind === 'xmindmark')).toBe(true)
  })
})

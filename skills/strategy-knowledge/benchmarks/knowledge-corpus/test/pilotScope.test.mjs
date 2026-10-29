import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { buildPilotModel, linkedAttachmentTitles, loadPageIngestRecords } from '../lib/pilotBuilder.mjs'

const repoRoot = resolve(import.meta.dirname, '../../../../..')

describe('26.08 XMind-only pilot scope', () => {
  it('accepts raw-space attachment links but ignores link-shaped code examples', () => {
    const body = [
      '[Current plan](attachments/qa plan final.xmind)',
      '`[Old inline](attachments/old feature.xmind)`',
      '<!-- [Old comment](attachments/commented feature.xmind) -->',
      '\\[Old escaped](attachments/escaped feature.xmind)',
      '```md',
      '[Old fenced](attachments/foreign feature.xmind)',
      '```',
    ].join('\n')

    expect([...linkedAttachmentTitles(body)]).toEqual(['qa plan final.xmind'])
  })

  it('never reads ingest records for unlinked historical attachments', async () => {
    const reads = []
    const page = {
      page_id: '1',
      attachments: [
        { attachment_id: 'linked', attachment_version: 1, media_type: 'application/x-xmind', title: 'qa_plan_final.xmind' },
        { attachment_id: 'history', attachment_version: 1, media_type: 'application/x-xmind', title: 'other-feature.xmind' },
      ],
    }
    const readIngest = async path => {
      reads.push(path)
      if (path.includes('/history/')) throw new Error('unrelated ingest is unreadable')
      return { attachment_id: 'linked', attachment_version: 1, title: 'qa_plan_final.xmind', status: 'converted' }
    }

    const result = await loadPageIngestRecords({
      mirrorRoot: '/mirror', page, linkedTitles: new Set(['qa_plan_final.xmind']), readIngest,
    })

    expect(reads).toHaveLength(1)
    expect(reads[0]).toContain('/linked/')
    expect(result.bound).toEqual([expect.objectContaining({ attachment_id: 'linked' })])
    expect(result.excluded).toEqual([expect.objectContaining({
      attachment_id: 'history', title: 'other-feature.xmind', reason: 'not-linked-by-page-body',
    })])
  })

  it('binds candidate roots to XMind attachments linked by each pinned page body', async () => {
    const pilot = await buildPilotModel({ repoRoot, release: '26.08' })
    expect(pilot.dispositions).toHaveLength(17)
    expect(pilot.candidates).toHaveLength(8)
    expect(pilot.skips).toHaveLength(9)
    expect(pilot.candidates.reduce((total, candidate) => total + candidate.hierarchy.roots.length, 0)).toBe(9)
    expect(pilot.skips.every(item => item.skip_reason === 'no-xmind-source')).toBe(true)
    expect(pilot.candidates.map(item => item.case.case_id)).toEqual([
      'BCVE-6124', 'BCED-1804', 'BCVE-5671', 'BCVE-8235',
      'BCFR-4963', 'BCVE-6862', 'BCED-5432', 'BCDA-10101',
    ])
    expect(pilot.candidates.every(item => item.source.source_kind === 'xmindmark')).toBe(true)

    const byId = new Map(pilot.candidates.map(candidate => [candidate.case.case_id, candidate]))
    for (const [caseId, terminalNodes] of [['BCDA-10101', 176], ['BCED-5432', 171]]) {
      const candidate = byId.get(caseId)
      expect(candidate.source.roots).toHaveLength(1)
      expect(candidate.source.roots[0].title).toBe('qa_plan_final.xmind')
      expect(candidate.source.excluded_attachments).toHaveLength(9)
      expect(candidate.source.excluded_attachments.every(item => item.reason === 'not-linked-by-page-body')).toBe(true)
      expect(candidate.coverage.leaves).toHaveLength(terminalNodes)
    }
  })
})

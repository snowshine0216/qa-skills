import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { diagnoseXMindBytes } from '../diagnose.mjs'

describe('XMind diagnosis', () => {
  it('reports digest, magic, MIME, size, representation, and limits without writing', async () => {
    const zip = new JSZip()
    zip.file('content.json', '[]')
    const bytes = await zip.generateAsync({ type: 'nodebuffer' })

    const result = await diagnoseXMindBytes({ bytes, mediaType: 'application/x-xmind', title: 'plan.xmind' })

    expect(result).toMatchObject({
      media_type: 'application/x-xmind', magic: '504b0304', size: bytes.length,
      representation: 'zen-json', limit_result: 'accepted',
    })
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/)
  })

  it('reports malformed input with a release-blocking failure code', async () => {
    const result = await diagnoseXMindBytes({ bytes: Buffer.from('broken'), title: 'broken.xmind' })
    expect(result).toMatchObject({
      limit_result: 'rejected', failure_code: 'malformed', release_gate_impact: true,
    })
  })
})

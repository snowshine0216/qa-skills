import { describe, expect, it } from 'vitest'
import { restoreAnchors } from '../../../lib/progress-tracking/planSync/mechanics.mjs'
import { adoptCheckBindings } from '../../../lib/progress-tracking/planSync/adoption.mjs'
import { sha256Bytes } from '../../../../../../lib/canonical-json.mjs'

const ids = ['scenario-01--Library-Report--authoring', 'scenario-02--Library-Report--authoring']
const manifest = { execution_units: ids.map((id) => ({ id, kind: 'browser' })), checks: [] }
describe('raw-byte anchor and metadata repair', () => {
  it('retains CRLF, spacing and opaque fenced content while inserting one unambiguous anchor', () => {
    const text = `### ${ids[0]} — title\r\n**Setup:**\r\nKeep  double spaces.\r\n\`\`\`md\r\n### opaque example\r\n\`\`\`\r\n`
    const result = restoreAnchors(Buffer.from(text), [ids[0]], manifest)
    expect(result.anchors).toBe(1)
    expect(result.bytes.toString()).toBe(`<!-- unit: ${ids[0]} -->\r\n${text}`)
  })

  it('binds an identical ID-less line to the exact selected unit without changing its sibling', () => {
    const line = '- [ ] Open → Visible'
    const text = ids.map((id) => `<!-- unit: ${id} -->\r\n### ${id} — title\r\n**Checks:**\r\n${line}\r\n`).join('')
    const adoption = { packet: { check_bindings: [{ unit_id: ids[1], shard_file: 'library-01.md', authored_line_sha256: sha256Bytes(line), check_id: 'new-id' }] } }
    const next = adoptCheckBindings(Buffer.from(text), 'library-01.md', adoption, { ...manifest, checks: [{ unit_id: ids[1], check_id: 'new-id' }] })
    expect(next.toString()).toBe(text.slice(0, text.lastIndexOf(line)) + '- [ ] `new-id` Open → Visible\r\n')
  })
})

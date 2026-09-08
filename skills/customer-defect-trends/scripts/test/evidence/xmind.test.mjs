import { describe, expect, it } from 'vitest'
import { convertXMindEvidence, parseMarkdownTopics } from '../../lib/evidence/xmind.mjs'

const ATTACHMENT = { id: 'att-9', version: 3 }

describe('xmind evidence', () => {
  it('parses markdown headings as topics', () => {
    expect(parseMarkdownTopics('# QA Plan\n## Scenario: login\n## Scenario: export')).toEqual([
      'QA Plan',
      'Scenario: login',
      'Scenario: export',
    ])
  })

  it('EVD-07 XMind topic omitted from page body is retained with version/source', async () => {
    const result = await convertXMindEvidence({
      convertXMind: async () => ({
        status: 'usable',
        text: '# QA Plan\n## Scenario: login\n## Scenario: export filter\n',
        sha256: 'a'.repeat(64),
      }),
      inputPath: '/tmp/plan.xmind',
      attachment: ATTACHMENT,
      pageBody: '# QA Plan\n## Scenario: login\n',
      now: () => '2026-09-01T00:00:00.000Z',
    })
    expect(result.completeness.status).toBe('complete')
    expect(result.identity.kind).toBe('xmind')
    expect(result.identity.id).toBe('att-9')
    expect(result.identity.version).toBe(3)
    expect(result.identity.digest).toBe('a'.repeat(64))
    const titles = result.scenarios.map((row) => row.title)
    expect(titles).toContain('Scenario: export filter')
    expect(result.scenarios.find((row) => row.title === 'Scenario: export filter')).toMatchObject({
      omittedFromPage: true,
      attachment_id: 'att-9',
      attachment_version: 3,
      kind: 'xmind',
    })
  })

  it('EVD-08 conversion/permission failure is unknown, never no-test', async () => {
    const failed = await convertXMindEvidence({
      convertXMind: async () => ({
        status: 'failed',
        error: { code: 'conversion-error', message: 'parser exploded' },
      }),
      inputPath: '/tmp/plan.xmind',
      attachment: ATTACHMENT,
      pageBody: '# QA Plan\n',
      now: () => '2026-09-01T00:00:00.000Z',
    })
    expect(failed.completeness.status).toBe('unavailable')
    expect(failed.completeness.capReason).toBe('conversion-failed')
    expect(failed.evidenceStatus).toBe('unknown')
    expect(JSON.stringify(failed)).not.toMatch(/no-test/)
    expect(failed.identity.kind).toBe('xmind')
    expect(failed.identity.id).toBe('att-9')

    const denied = await convertXMindEvidence({
      convertXMind: async () => {
        const error = new Error('forbidden')
        error.code = 'permission'
        throw error
      },
      inputPath: '/tmp/plan.xmind',
      attachment: ATTACHMENT,
      now: () => '2026-09-01T00:00:00.000Z',
    })
    expect(denied.completeness.status).toMatch(/unavailable|unknown/)
    expect(denied.evidenceStatus).toBe('unknown')
    expect(JSON.stringify(denied)).not.toMatch(/no-test/)
  })
})

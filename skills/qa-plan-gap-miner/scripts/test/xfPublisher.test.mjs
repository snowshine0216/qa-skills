import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import fixture from './fixtures/comparison/approved-generalizable.json' with { type: 'json' }
import { promotePlanComparison } from '../lib/comparisonPromotion.mjs'
import { createXfApprovalEvent } from '../lib/xfApproval.mjs'
import { publishApprovedXfProposal } from '../lib/xfPublisher.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('publishApprovedXfProposal', () => {
  it('writes the reviewed article once through the gap-miner-owned namespace', async () => {
    const knowledgeRoot = mkdtempSync(join(tmpdir(), 'xf-publisher-'))
    roots.push(knowledgeRoot)
    const proposal = promotePlanComparison(fixture).proposals[0]
    const event = createXfApprovalEvent(proposal, { reviewer: 'xf-owner' })
    const first = await publishApprovedXfProposal({ knowledgeRoot, proposal, event })
    const replay = await publishApprovedXfProposal({ knowledgeRoot, proposal, event })

    expect(first.status).toBe('published')
    expect(replay.status).toBe('already-published')
    expect(existsSync(first.article_path)).toBe(true)
    expect(readFileSync(first.article_path, 'utf8')).toContain('owner: qa-plan-gap-miner')
    expect(readFileSync(first.article_path, 'utf8')).toContain('status: reviewed')
  })
})

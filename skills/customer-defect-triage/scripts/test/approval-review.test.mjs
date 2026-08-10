import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { hashSupportActorRegistry } from '../lib/source-approvals.mjs'
import { reviewSourceApprovals } from '../lib/approval-review.mjs'

const registry = { supportActorAccountIds: ['712020:82dc7a64-83b7-48c8-9fe6-ce896a320b6c'] }
const approval = {
  decision: 'approved', approvedBy: 'xuyin', approvedAt: '2026-08-10T00:00:00.000Z',
  activeAccountIds: registry.supportActorAccountIds, registryHash: hashSupportActorRegistry(registry),
}

describe('reviewSourceApprovals', () => {
  it('fails closed when a deferred exact Case Status field decision has another field name', async () => {
    const root = await mkdtemp(join(tmpdir(), 'approval-review-'))
    const paths = {
      supportAllowlistPath: join(root, 'registry.json'), supportApprovalPath: join(root, 'approval.json'),
      caseStatusDecisionPath: join(root, 'case-status.json'), outputDir: join(root, 'output'), approvedBy: 'xuyin',
    }
    await Promise.all([
      writeFile(paths.supportAllowlistPath, `${JSON.stringify(registry)}\n`),
      writeFile(paths.supportApprovalPath, `${JSON.stringify(approval)}\n`),
      writeFile(paths.caseStatusDecisionPath, '{"decision":"deferred","fieldId":"customfield_10128","fieldName":"Priority"}\n'),
    ])

    await expect(reviewSourceApprovals(paths)).resolves.toMatchObject({
      approved: false, caseStatusLabelFailClosed: false,
    })
  })
})

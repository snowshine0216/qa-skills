import { it, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildPhase5aValidationBundle } from '../../lib/postValidate/phase5aValidationBundle.mjs'
import { writeProjectionPacket, technicalOccupancyFixture } from '../spineEvidence/fixtures/projectionFixture.mjs'

it('phase5a review and foundational wording checks share the same complete source proof', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'phase5a-technical-quality-'))
  try {
    const packet = await writeProjectionPacket(runDir, { fixture: technicalOccupancyFixture() })
    await mkdir(join(runDir, 'drafts'))
    const beforePath = join(runDir, 'drafts/qa_plan_phase4b_r1.md')
    const afterPath = join(runDir, 'drafts/qa_plan_phase5a_r1.md')
    const reviewNotesPath = join(runDir, 'context/review_notes_FIX-1.md')
    await writeFile(beforePath, packet.planText); await writeFile(afterPath, packet.planText)
    await writeFile(reviewNotesPath, '# Review notes\n')
    await writeFile(join(runDir, 'context/coverage_ledger_FIX-1.json'), '{"candidates":[]}')
    const state = { task: { feature_id: 'FIX-1', spine_coverage_contract_version: 1 }, run: {} }
    const bundle = await buildPhase5aValidationBundle('FIX-1', runDir, state, { reviewNotesContent: '# Review notes\n', reviewDeltaContent: '# Delta\n', reviewNotesPath, beforeContent: packet.planText, beforePath, afterContent: packet.planText, afterPath, auditReqs: [], phase5aAuditSidecar: {}, lensAuditCheck: { label: 'fixture lens', result: { ok: true, failures: [] } } })
    expect(bundle.checks.find(row => row.label === 'phase5a executable steps').result).toMatchObject({ ok: true, failures: [] })
    expect(bundle.foundationalReadiness.checks.find(row => row.id === 'executable_language').status).toBe('pass')
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

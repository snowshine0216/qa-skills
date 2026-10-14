import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runBehavioralTriage } from '../../lib/exploration/behavioralTriage.mjs'
import { candidate, commitScenario, writeJson } from './fixtures/behavioralTriageReviewFixtures.mjs'
import {
  confirmationDecision, writeConfirmationEvidence,
} from './fixtures/behavioralConfirmationFixtures.mjs'

const roots = []
const makeRun = () => { const root = mkdtempSync(join(tmpdir(), 'btri-integrity-')); roots.push(root); return root }
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

async function candidateFinding(root) {
  commitScenario(root, candidate())
  await runBehavioralTriage({ runDir: root, now: () => '2026-09-24T01:00:00.000Z' })
  return JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
}

function writeConfirmation(root, finding) {
  const evidence = writeConfirmationEvidence(root, finding)
  writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
    confirmationDecision(finding, evidence))
  return evidence
}

const records = (root) => readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
  .trim().split('\n').map(JSON.parse)

describe('Stage 8 confirmation authority integrity', () => {
  it('downgrades prior confirmation when receipt identity changes', async () => {
    const root = makeRun(), finding = await candidateFinding(root)
    const evidence = writeConfirmation(root, finding)
    await runBehavioralTriage({ runDir: root, now: () => '2026-09-24T02:00:00.000Z' })
    writeJson(join(root, evidence.receiptRef), {
      ...evidence.receipt, scope: { ...finding.scope, account: 'account-elsewhere' },
    })

    const summary = await runBehavioralTriage({ runDir: root,
      now: () => '2026-09-24T03:00:00.000Z' })

    expect(summary).toMatchObject({ appendedCount: 1, inconclusiveCount: 1 })
    expect(records(root).at(-1)).toMatchObject({ confirmation: 'inconclusive',
      disposition_reason: 'confirmation_evidence_invalid' })
  })

  it.each(['same-file', 'overwritten'])('rejects %s clean-baseline evidence', async (variant) => {
    const root = makeRun(), finding = await candidateFinding(root)
    const evidence = writeConfirmation(root, finding)
    if (variant === 'overwritten') writeJson(join(root, evidence.baselineRef), {})
    else writeJson(join(root, evidence.receiptRef), { ...evidence.receipt,
      reproduction: { evidence_ref: evidence.baselineRef,
        evidence_sha256: evidence.receipt.baseline.evidence_sha256 } })

    const summary = await runBehavioralTriage({ runDir: root,
      now: () => '2026-09-24T02:00:00.000Z' })

    expect(summary).toMatchObject({ appendedCount: 1, inconclusiveCount: 1 })
    expect(records(root).at(-1)).toMatchObject({ confirmation: 'inconclusive',
      disposition_reason: 'confirmation_evidence_invalid' })
  })

  it('rejects a forged persisted terminal row without its parent disposition and receipt', async () => {
    const root = makeRun(), finding = await candidateFinding(root)
    const forged = { ...finding, confirmation: 'confirmed', confirmation_evidence: {
      authored_by: 'parent', reproduced: true, source_ref: 'forged.json',
      source_sha256: 'b'.repeat(64), evidence_refs: ['forged.json'] } }
    writeJson(join(root, 'behavioral_findings.jsonl'), forged)

    const summary = await runBehavioralTriage({ runDir: root,
      now: () => '2026-09-24T02:00:00.000Z' })

    expect(summary.rejectedCount).toBeGreaterThan(0)
    expect(records(root).at(-1).confirmation).not.toBe('confirmed')
  })
})

import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runBehavioralTriage } from '../../lib/exploration/behavioralTriage.mjs'
import {
  admittedExplorationFixture, auxiliaryAdmissionFixture, sameFingerprintSourcesFixture,
} from './fixtures/behavioralExplorationAdmissionFixture.mjs'
import {
  confirmationDecision, writeConfirmationEvidence,
} from './fixtures/behavioralConfirmationFixtures.mjs'
import { writeJson } from './fixtures/behavioralTriageReviewFixtures.mjs'

const latestFinding = async (runDir) => (await readFile(
  join(runDir, 'behavioral_findings.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse).at(-1)

describe('Stage 8 exploration source admission', () => {
  it('rejects unadmitted exploration behavioral source before publication', async () => {
    const files = await auxiliaryAdmissionFixture()

    const summary = await runBehavioralTriage({ runDir: files.runDir })

    expect(summary).toMatchObject({ written: false, findingCount: 0,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
  })

  it.each([
    ['JSON null', 'null\n'], ['empty bytes', ''], ['malformed bytes', '{broken'],
    ['conflicting object', '{}\n'],
  ])('rejects pointer-present rewritten subtype with %s', async (_label, pointer) => {
    const files = await auxiliaryAdmissionFixture({ subtype: 'readiness', pointer })

    const summary = await runBehavioralTriage({ runDir: files.runDir })

    expect(summary).toMatchObject({ written: false, findingCount: 0,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
  })

  it('rejects a rewritten subtype when the exploration pointer is a dangling symlink', async () => {
    const files = await auxiliaryAdmissionFixture({ subtype: 'readiness' })
    const commits = join(files.runDir, 'exploration', 'commits')
    await mkdir(commits, { recursive: true })
    await symlink('missing-target.json', join(commits, `${files.auxId}.json`))

    const summary = await runBehavioralTriage({ runDir: files.runDir })

    expect(summary).toMatchObject({ written: false, findingCount: 0,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
  })

  it('retains genuine settled exploration candidate', async () => {
    const files = await admittedExplorationFixture()

    const summary = await runBehavioralTriage({ runDir: files.runDir })

    expect(summary).toMatchObject({ findingCount: 1, inconclusiveCount: 0, rejectedCount: 0 })
    await expect(latestFinding(files.runDir)).resolves.toMatchObject({ confirmation: 'candidate',
      sources: [expect.objectContaining({ source_authority_state: 'valid' })] })
  })

  it('rejects settled exploration when the current run identity changed', async () => {
    const files = await admittedExplorationFixture()
    writeJson(join(files.runDir, 'run.json'), { run_id: 'foreign-run' })

    const summary = await runBehavioralTriage({ runDir: files.runDir })

    expect(summary).toMatchObject({ written: false, findingCount: 0,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
  })

  it('keeps no-pointer legacy auxiliary candidate', async () => {
    const files = await auxiliaryAdmissionFixture({ subtype: 'diagnosis' })

    const summary = await runBehavioralTriage({ runDir: files.runDir })

    expect(summary).toMatchObject({ findingCount: 1, inconclusiveCount: 0, rejectedCount: 0 })
  })

  it('omits new unadmitted source despite valid same-fingerprint scope', async () => {
    const files = await sameFingerprintSourcesFixture()

    const summary = await runBehavioralTriage({ runDir: files.runDir })
    const finding = await latestFinding(files.runDir)

    expect(summary).toMatchObject({ findingCount: 1, inconclusiveCount: 0,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
    expect(finding.sources).toHaveLength(1)
    expect(finding.sources[0]).toMatchObject({ execution: files.valid.candidate.execution,
      source_authority_state: 'valid' })
  })

  it('downgrades a previously stored exact source when exploration authority is lost', async () => {
    const files = await auxiliaryAdmissionFixture({ subtype: 'readiness' })
    await runBehavioralTriage({ runDir: files.runDir, now: () => '2026-09-24T01:00:00.000Z' })
    const initial = await latestFinding(files.runDir)
    const evidence = writeConfirmationEvidence(files.runDir, initial)
    writeJson(join(files.runDir, 'control', 'behavioral_dispositions.jsonl'),
      confirmationDecision(initial, evidence))
    await runBehavioralTriage({ runDir: files.runDir, now: () => '2026-09-24T01:30:00.000Z' })
    const manifest = JSON.parse(await readFile(files.manifestPath, 'utf8'))
    await writeFile(files.manifestPath, `${JSON.stringify({ ...manifest, subtype: 'exploration' })}\n`)

    const summary = await runBehavioralTriage({ runDir: files.runDir,
      now: () => '2026-09-24T02:00:00.000Z' })
    const finding = await latestFinding(files.runDir)

    expect(summary).toMatchObject({ findingCount: 1, inconclusiveCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
    expect(finding).toMatchObject({ confirmation: 'inconclusive',
      disposition_reason: 'source_authority_invalid', sources: [expect.objectContaining({
        execution: files.candidate.execution, source_authority_state: 'invalid',
      })] })
  })
})

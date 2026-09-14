import { mkdtemp, rm } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, onTestFinished, test } from 'vitest'
import { readStage2CaptureEvidence } from '../../scripts/lib/evidence/stage2Journeys.mjs'
import { writeJourneyFiles, LIVE_URL } from './fixtures/stage2CaptureFixture.mjs'

async function resultFor(id, mutate, omit) {
  const root = await mkdtemp(join(tmpdir(), 'cdt-s2-evidence-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const row = writeJourneyFiles(root, id, LIVE_URL, mutate)
  return () => readStage2CaptureEvidence({
    title: row.title, projectName: row.projectName,
    testResult: { status: 'passed', attachments: row.attachments.filter(item => item.name !== omit) },
    readFile: readFileSync,
  })
}

describe('stage 2 capture evidence validation', () => {
  test('rejects a passed Playwright result with missing mandatory journey evidence', async () => {
    const read = await resultFor('S2-NAVIGATION-PARITY@recovery-desktop', undefined, 'journey-evidence')
    expect(read).toThrow(/journey schema/)
  })

  test('rejects a matched dossier claim when no case was opened', async () => {
    const read = await resultFor('S2-ORIGIN-MEMBERS@recovery-desktop', value => ({
      ...value, dossier: { ...value.dossier, opened: false },
    }))
    expect(read).toThrow(/opened case/)
  })

  test('rejects mismatched journey identity and member populations', async () => {
    const wrongId = await resultFor('S2-ORIGIN-MEMBERS@recovery-desktop', value => ({
      ...value, journeyId: 'S2-ORIGIN-MEMBERS@recovery-mobile',
    }))
    const wrongMembers = await resultFor('S2-ORIGIN-MEMBERS@recovery-mobile', value => ({
      ...value, buckets: value.buckets.map(row => row.bucket === 'unknown'
        ? { ...row, uiMemberIds: ['WRONG-1'] } : row),
    }))
    expect(wrongId).toThrow(/journey ID/)
    expect(wrongMembers).toThrow(/unknown.*UI.*API/i)
  })

  test('rejects body overflow and missing independently selected release inventory', async () => {
    const overflow = await resultFor('S2-NAVIGATION-PARITY@recovery-mobile', value => ({
      ...value, layout: { ...value.layout, bodyOverflow: true },
    }))
    const inventory = await resultFor('S2-ORIGIN-MEMBERS@recovery-desktop', value => ({
      ...value, origins: { ...value.origins, featureInventories: value.origins.featureInventories.slice(0, 1) },
    }))
    expect(overflow).toThrow(/body overflow/)
    expect(inventory).toThrow(/25\.11.*25\.12/)
  })
})

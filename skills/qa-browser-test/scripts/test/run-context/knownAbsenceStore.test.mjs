import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  KNOWN_ABSENCE_SCHEMA_VERSION,
  readKnownAbsences,
  recordKnownAbsence,
} from '../../lib/run-context/knownAbsenceStore.mjs'

const proof = (patch = {}) => ({
  key: 'library.pause-consumption-controls',
  error_code: 'UI_CONTROL_ABSENT',
  proving_unit: 'scenario-02',
  evidence: { result_path: 'scenarios/scenario-02/result.json', screenshot: null },
  recorded_at: '2026-08-27T01:00:00.000Z',
  ...patch,
})

describe('knownAbsenceStore — run-scoped first proof', () => {
  let runDir

  beforeEach(async () => { runDir = await mkdtemp(join(tmpdir(), 'qbt-known-absence-')) })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  it('returns an empty versioned registry when the file is missing', async () => {
    expect(await readKnownAbsences(runDir)).toEqual({
      schema_version: KNOWN_ABSENCE_SCHEMA_VERSION,
      absences: [],
    })
  })

  it('degrades a corrupt or wrong-schema registry to empty so damage never enables skipping', async () => {
    await writeFile(join(runDir, 'known_absences.json'), '{nope')
    expect(await readKnownAbsences(runDir)).toEqual({ schema_version: 1, absences: [] })

    await writeFile(join(runDir, 'known_absences.json'), JSON.stringify({ schema_version: 99, absences: [proof()] }))
    expect(await readKnownAbsences(runDir)).toEqual({ schema_version: 1, absences: [] })
  })

  it('persists the schema and exact proving result/screenshot evidence pointer', async () => {
    const registry = await recordKnownAbsence(runDir, proof())
    expect(registry).toEqual({ schema_version: 1, absences: [proof()] })
    expect(JSON.parse(await readFile(join(runDir, 'known_absences.json'), 'utf8'))).toEqual(registry)
  })

  it('keeps the first proof for a key and never replaces its evidence or timestamp', async () => {
    await recordKnownAbsence(runDir, proof())
    const registry = await recordKnownAbsence(runDir, proof({
      proving_unit: 'scenario-16',
      evidence: { result_path: 'scenarios/scenario-16/result.json', screenshot: 'scenarios/scenario-16/screenshots/pause.png' },
      recorded_at: '2026-08-27T02:00:00.000Z',
    }))

    expect(registry.absences).toEqual([proof()])
  })

  it('atomically publishes one clean target with no temporary sibling left behind', async () => {
    await recordKnownAbsence(runDir, proof())
    expect(await readdir(runDir)).toEqual(['known_absences.json'])
    expect(await readFile(join(runDir, 'known_absences.json'), 'utf8')).toMatch(/\n$/)
  })

  it('first-wins per key plus context fingerprint so Keep Only proofs on different objects both record', async () => {
    const keepOnly = (objectId) => proof({
      key: 'library.keep-only-exclude',
      proving_unit: `scenario-${objectId}`,
      evidence: { result_path: `scenarios/scenario-${objectId}/result.json`, screenshot: null },
      context: {
        surface: 'Library-Report',
        mode: 'consumption',
        object_id_or_name: objectId,
        permissions_or_account: 'ai-admin-2',
        build_identity: '11.6.1000.00549',
      },
    })

    await recordKnownAbsence(runDir, keepOnly('RPT_A'))
    const registry = await recordKnownAbsence(runDir, keepOnly('RPT_B'))
    const again = await recordKnownAbsence(runDir, keepOnly('RPT_A'))

    expect(registry.absences.map((entry) => entry.context.object_id_or_name)).toEqual(['RPT_A', 'RPT_B'])
    expect(again.absences).toHaveLength(2)
    expect(again.absences[0].proving_unit).toBe('scenario-RPT_A')
  })
})

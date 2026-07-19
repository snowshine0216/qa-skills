// Fixture provenance + integrity gate (drift-remediation plan §2.4).
//
// Every frozen fixture that replaced a mutable `output/qa-plan-orchestrator/`
// read carries an adjacent `provenance.json`. This suite fails when the bytes
// on disk and that record disagree — the failure mode a checksum exists to
// catch: someone hand-edits a fixture to make a pin pass, and the "reviewed
// artifact" quietly stops being the artifact anyone reviewed.
//
// This test only VERIFIES. It never rewrites a fixture or a provenance record —
// refresh is manual and diff-reviewed via
// `scripts/refreshCoverageContractFixtures.mjs` (grill decision 14).

import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURE_ROOT = join(HERE, 'fixtures')

// Fixture families migrated off mutable output by the drift-remediation plan.
const PROVENANCED_FAMILIES = ['coverage-contract-real-plans', 'seedNormalizer']

const REQUIRED_FIELDS = [
  'feature_key',
  'fixture_file',
  'fixture_sha256',
  'contract_purpose',
  'recompute_command',
]

const REQUIRED_SOURCE_FIELDS = ['run_path', 'generated_at', 'sha256', 'redaction']

function fixtureCases() {
  const cases = []
  for (const family of PROVENANCED_FAMILIES) {
    const familyDir = join(FIXTURE_ROOT, family)
    if (!existsSync(familyDir)) continue
    for (const key of readdirSync(familyDir).sort()) {
      const dir = join(familyDir, key)
      if (!statSync(dir).isDirectory()) continue
      cases.push({ family, key, dir })
    }
  }
  return cases
}

const CASES = fixtureCases()

describe('frozen fixture provenance', () => {
  it('every provenanced fixture family is present (the migration did not silently vanish)', () => {
    for (const family of PROVENANCED_FAMILIES) {
      expect(existsSync(join(FIXTURE_ROOT, family))).toBe(true)
    }
    expect(CASES.length).toBeGreaterThanOrEqual(3)
  })

  for (const { family, key, dir } of CASES) {
    describe(`${family}/${key}`, () => {
      const provenancePath = join(dir, 'provenance.json')

      it('carries a provenance.json with the required review metadata', () => {
        expect(existsSync(provenancePath)).toBe(true)
        const provenance = JSON.parse(readFileSync(provenancePath, 'utf8'))

        for (const field of REQUIRED_FIELDS) {
          expect(provenance[field], `missing provenance field: ${field}`).toBeTruthy()
        }
        for (const field of REQUIRED_SOURCE_FIELDS) {
          expect(provenance.source?.[field], `missing provenance.source field: ${field}`).toBeTruthy()
        }
        expect(provenance.feature_key).toBe(key)

        // Repository-relative source metadata only — never an absolute developer
        // path and never a climb out of the repository.
        expect(provenance.source.run_path.startsWith('/')).toBe(false)
        expect(provenance.source.run_path.startsWith('..')).toBe(false)
      })

      it('records the approved pins alongside the checksum', () => {
        const provenance = JSON.parse(readFileSync(provenancePath, 'utf8'))
        // The checksum proves the bytes are unchanged; the pins are what the
        // reviewer actually approved. Without this, a provenance record could
        // carry a correct hash and no approved numbers at all.
        expect(provenance.pins, 'provenance records no approved pins').toBeTruthy()
        expect(Object.keys(provenance.pins).length).toBeGreaterThan(0)
        for (const [name, value] of Object.entries(provenance.pins)) {
          expect(Number.isInteger(value), `pin ${name} is not an integer`).toBe(true)
        }
      })

      it('fixture bytes still match the SHA-256 recorded in provenance', () => {
        const provenance = JSON.parse(readFileSync(provenancePath, 'utf8'))
        const fixturePath = join(dir, provenance.fixture_file)
        expect(existsSync(fixturePath)).toBe(true)

        const actual = createHash('sha256').update(readFileSync(fixturePath)).digest('hex')
        expect(actual).toBe(provenance.fixture_sha256)
      })
    })
  }
})

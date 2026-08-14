import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyFaultCase } from '../../lib/completeness/replay.mjs'

export const FIXTURE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../fixtures/completeness-publication-fault-matrix.json',
)

export const loadFixture = async () => JSON.parse(await readFile(FIXTURE_PATH, 'utf8'))

export const caseInput = (fixture, name) => {
  const testCase = fixture.cases.find((row) => row.name === name)
  return applyFaultCase(fixture.complete, testCase)
}

export const COMMIT = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
export const TREE = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'

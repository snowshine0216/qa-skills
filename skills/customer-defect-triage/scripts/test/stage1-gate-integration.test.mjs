import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writeGateResult } from '../lib/gate-writer.mjs'
import { requireGate } from '../lib/gate-command.mjs'
import { COMMIT, createStage1Fixture } from './stage1-evidence-fixture.mjs'

const options = (outputDir) => ({
  stage: 1, decision: 'green', automatedIds: ['A1', 'A2', 'A3', 'A4', 'A5'],
  eyeballIds: ['E1', 'E2'], approvedBy: 'xuyin', outputDir,
})

const runtime = (fixture) => ({
  worktreeStatus: () => '', headCommit: () => COMMIT,
  validateEvidenceClosure: fixture.validate,
})

const gateDeps = (fixture) => ({
  home: () => fixture.home, currentCommit: () => COMMIT,
  readJson: async (path) => JSON.parse(await readFile(path, 'utf8')),
  readText: (path) => readFile(path, 'utf8'),
  validateEvidenceClosure: fixture.validate,
})

const writeGate = async () => {
  const fixture = await createStage1Fixture()
  const result = await writeGateResult(options(fixture.root), runtime(fixture))
  return { fixture, result }
}

describe('Stage 1 persisted gate integration', () => {
  it('writes the canonical complete artifact map and passes require-gate', async () => {
    const { fixture, result } = await writeGate()
    const closure = await fixture.validate()
    expect(result.document.artifactHashes).toEqual(closure.artifactHashes)
    expect(result.document.evidenceBindings).toEqual(closure.bindings)
    await expect(requireGate(1, gateDeps(fixture))).resolves.toMatchObject({ commit: COMMIT })
  })

  it.each([
    ['a missing persisted hash', async (path) => {
      const gate = JSON.parse(await readFile(path, 'utf8')); delete gate.artifactHashes['automated/A1/result.json']
      await writeFile(path, `${JSON.stringify(gate)}\n`)
    }],
    ['an extra persisted hash', async (path) => {
      const gate = JSON.parse(await readFile(path, 'utf8')); gate.artifactHashes['unexpected.json'] = 'a'.repeat(64)
      await writeFile(path, `${JSON.stringify(gate)}\n`)
    }],
    ['a substituted check path', async (path) => {
      const gate = JSON.parse(await readFile(path, 'utf8')); gate.automatedChecks[0].evidence = 'automated/A1/vitest.json'
      await writeFile(path, `${JSON.stringify(gate)}\n`)
    }],
    ['artifact byte drift', async (_path, root) => writeFile(join(root, 'eyeball/E1/reconciliation.md'), `commit: ${COMMIT}\ndrift\n`)],
  ])('fails closed for %s', async (_label, mutate) => {
    const { fixture, result } = await writeGate()
    await mutate(result.path, fixture.root)
    await expect(requireGate(1, gateDeps(fixture))).rejects.toThrow()
  })
})

import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { canonicalLeanJson } from '../../../../../../lib/canonical-json.mjs'
import { commitAuxiliaryResult } from '../../../lib/execution-control/auxiliaryCommit.mjs'
import { prepareTerminalCommitFixture } from './charterTerminalLifecycleFixture.mjs'
import {
  candidate, commitAuxiliary, writeJson,
} from './behavioralTriageReviewFixtures.mjs'

const auxiliaryCandidate = (auxId, overrides = {}) => candidate({
  generation: 1, unitKind: 'auxiliary', unitId: auxId,
  evidenceRef: `auxiliary/${auxId}/attempts/1/evidence/after.json`,
  ...overrides,
})

export async function auxiliaryAdmissionFixture({
  auxId = `aux-${'1'.repeat(64)}`, subtype = 'exploration', pointer = 'absent',
  candidateOverrides = {}, runDir,
} = {}) {
  const root = runDir ?? await mkdtemp(join(tmpdir(), 'qbt-behavioral-admission-'))
  const behavioralCandidate = auxiliaryCandidate(auxId, candidateOverrides)
  writeJson(join(root, 'run.json'), { run_id: 'run-1' })
  commitAuxiliary(root, { original: behavioralCandidate })
  const manifestPath = join(root, 'auxiliary', auxId, 'manifest.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  writeJson(manifestPath, { ...manifest, subtype })
  if (pointer !== 'absent') {
    const pointerPath = join(root, 'exploration', 'commits', `${auxId}.json`)
    await mkdir(dirname(pointerPath), { recursive: true })
    await writeFile(pointerPath, pointer)
  }
  return { runDir: root, auxId, candidate: behavioralCandidate, manifestPath }
}

export async function admittedExplorationFixture() {
  const prepared = await prepareTerminalCommitFixture({ runtimeBinding: true })
  const { files, result, resultFile, publishDisposition } = prepared
  const evidenceRef = result.evidence_refs[0]
  const behavioralCandidate = {
    schema_version: 'qbt-behavioral-candidate/v1', source: 'exploration',
    oracle: { description: 'Save persists', source_ref: 'spec.md#save' },
    expected_behavior: 'Save persists', observed_behavior: 'Save resets',
    reproduction_steps: ['Save', 'Reopen'], evidence_refs: [evidenceRef],
    execution: { run_id: 'run-1', unit_kind: 'auxiliary', unit_id: result.aux_id,
      generation: 1, source_fingerprint: files.auxiliary.source_fingerprint },
    scope: files.auxiliary.scope, confirmation: 'candidate',
  }
  await writeFile(resultFile, canonicalLeanJson({ ...result,
    behavioral_candidates: [behavioralCandidate] }))
  await commitAuxiliaryResult({ runDir: files.runDir, auxId: result.aux_id,
    generation: 1, resultFile, publishDisposition })
  return { runDir: files.runDir, candidate: behavioralCandidate }
}

export async function sameFingerprintSourcesFixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-behavioral-shared-scope-'))
  const valid = await auxiliaryAdmissionFixture({ runDir,
    auxId: `aux-${'2'.repeat(64)}`, subtype: 'readiness' })
  const invalid = await auxiliaryAdmissionFixture({ runDir,
    auxId: `aux-${'3'.repeat(64)}`, subtype: 'exploration' })
  return { runDir, valid, invalid }
}

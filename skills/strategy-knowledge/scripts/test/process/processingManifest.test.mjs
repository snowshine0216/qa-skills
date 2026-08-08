import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  createProcessingManifest,
  createProposedOutputManifest,
  createRunId,
  validateProcessingManifest,
  validateProposedOutputManifest,
  verifyStagingInput,
} from '../../lib/process/processingManifest.mjs'

const digest = value => `sha256:${createHash('sha256').update(value).digest('hex')}`

describe('processing manifests', () => {
  it('freezes only artifact-id-sorted Needs process records into a stable batch', () => {
    const state = {
      records: [
        { artifact_id: 'proposal:z', artifact_digest: digest('z'), projected_status: 'needs-process', path: 'staging/z.json' },
        { artifact_id: 'proposal:a', artifact_digest: digest('a'), projected_status: 'needs-process', path: 'staging/a.json' },
        { artifact_id: 'proposal:skip', artifact_digest: digest('skip'), projected_status: 'published', path: 'staging/skip.json' },
      ],
    }
    const manifest = createProcessingManifest({ reviewState: state, journalDigest: 'sha256:journal', workflowId: 'approved-knowledge-v1' })
    expect(manifest.inputs.map(input => input.artifact_id)).toEqual(['proposal:a', 'proposal:z'])
    expect(manifest.batch_key).toBe(createProcessingManifest({ reviewState: { records: [...state.records].reverse() }, journalDigest: 'sha256:journal', workflowId: 'approved-knowledge-v1' }).batch_key)
    expect(manifest).toMatchObject({ schema_version: 1, workflow_id: 'approved-knowledge-v1', journal_digest: 'sha256:journal' })
  })

  it('binds proposed output content and source attribution deterministically', () => {
    const input = createProcessingManifest({ reviewState: { records: [{ artifact_id: 'proposal:a', artifact_digest: digest('input'), projected_status: 'needs-process', source_path: 'staging/a.json' }] }, journalDigest: 'sha256:journal', workflowId: 'approved-knowledge-v1' })
    const manifest = createProposedOutputManifest({
      inputManifest: input,
      outputs: [{ path: 'domain/a.md', content: 'article', expected_prior_digest: null, source_artifact_ids: ['proposal:a'] }],
    })
    expect(manifest.outputs).toEqual([{
      path: 'domain/a.md', digest: digest('article'), content: 'article', expected_prior_digest: null, source_artifact_ids: ['proposal:a'],
    }])
    expect(manifest.outputs[0].source_artifact_ids).toEqual(['proposal:a'])
    expect(manifest.manifest_digest).toMatch(/^sha256:/)
  })

  it('requires every frozen output to bind absent or exact prior bytes', () => {
    const input = createProcessingManifest({ reviewState: { records: [{ artifact_id: 'proposal:a', artifact_digest: digest('a'), projected_status: 'needs-process', source_path: 'staging/a.json' }] }, journalDigest: 'sha256:journal', workflowId: 'approved-knowledge-v1' })
    expect(() => createProposedOutputManifest({ inputManifest: input, outputs: [{ path: 'domain/a.md', content: 'article', source_artifact_ids: ['proposal:a'] }] })).toThrow(/prior output state/i)
    expect(createProposedOutputManifest({ inputManifest: input, outputs: [{ path: 'domain/a.md', content: 'article', expected_prior_digest: digest('old'), source_artifact_ids: ['proposal:a'] }] }).outputs[0]).toMatchObject({ expected_prior_digest: digest('old') })
  })

  it('rejects output attribution outside the frozen input set and staging byte drift', () => {
    const input = createProcessingManifest({ reviewState: { records: [{ artifact_id: 'proposal:a', artifact_digest: digest('input'), projected_status: 'needs-process', source_path: 'staging/a.json' }] }, journalDigest: 'sha256:journal', workflowId: 'approved-knowledge-v1' })
    expect(() => createProposedOutputManifest({
      inputManifest: input,
      outputs: [{ path: 'domain/a.md', content: 'article', expected_prior_digest: null, source_artifact_ids: ['proposal:other'] }],
    })).toThrow('not in frozen inputs')
    expect(() => verifyStagingInput(input.inputs[0], Buffer.from('changed'))).toThrow('staging digest changed')
  })

  it('creates unique run identities independently of the stable logical batch', () => {
    expect(createRunId()).not.toBe(createRunId())
  })

  it('uses source_path and fails closed on persisted manifest tampering', () => {
    const manifest = createProcessingManifest({ reviewState: { records: [{ artifact_id: 'proposal:a', artifact_digest: digest('a'), projected_status: 'needs-process', source_path: 'staging/a.json' }] }, journalDigest: 'sha256:journal', workflowId: 'approved-knowledge-v1' })
    expect(manifest.inputs[0]).toMatchObject({ source_path: 'staging/a.json' })
    expect(() => validateProcessingManifest({ ...manifest, manifest_digest: 'sha256:tampered' })).toThrow('manifest digest')
  })

  it('fails closed when persisted output content, digest, or attribution differs', () => {
    const input = createProcessingManifest({ reviewState: { records: [{ artifact_id: 'proposal:a', artifact_digest: digest('a'), projected_status: 'needs-process', source_path: 'staging/a.json' }] }, journalDigest: 'sha256:journal', workflowId: 'approved-knowledge-v1' })
    const output = createProposedOutputManifest({ inputManifest: input, outputs: [{ path: 'domain/a.md', content: 'article', expected_prior_digest: null, source_artifact_ids: ['proposal:a'] }] })
    expect(() => validateProposedOutputManifest({ ...output, outputs: [{ ...output.outputs[0], content: 'changed' }] }, input)).toThrow('output digest')
    expect(() => validateProposedOutputManifest({ ...output, outputs: [{ ...output.outputs[0], source_artifact_ids: ['proposal:other'] }] }, input)).toThrow('frozen inputs')
  })
})

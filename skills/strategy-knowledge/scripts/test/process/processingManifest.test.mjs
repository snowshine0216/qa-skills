import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  createProcessingManifest,
  createProposedOutputManifest,
  createRunId,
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
    const input = { artifact_id: 'proposal:a', artifact_digest: digest('input'), path: 'staging/a.json' }
    const manifest = createProposedOutputManifest({
      inputManifest: { batch_key: 'sha256:batch', inputs: [input] },
      outputs: [{ path: 'domain/a.md', content: 'article', source_artifact_ids: ['proposal:a'] }],
    })
    expect(manifest.outputs).toEqual([{
      path: 'domain/a.md', digest: digest('article'), content: 'article', source_artifact_ids: ['proposal:a'],
    }])
    expect(manifest.outputs[0].source_artifact_ids).toEqual(['proposal:a'])
    expect(manifest.manifest_digest).toMatch(/^sha256:/)
  })

  it('rejects output attribution outside the frozen input set and staging byte drift', () => {
    const input = { artifact_id: 'proposal:a', artifact_digest: digest('input'), path: 'staging/a.json' }
    expect(() => createProposedOutputManifest({
      inputManifest: { batch_key: 'sha256:batch', inputs: [input] },
      outputs: [{ path: 'domain/a.md', content: 'article', source_artifact_ids: ['proposal:other'] }],
    })).toThrow('not in frozen inputs')
    expect(() => verifyStagingInput(input, Buffer.from('changed'))).toThrow('staging digest changed')
  })

  it('creates unique run identities independently of the stable logical batch', () => {
    expect(createRunId()).not.toBe(createRunId())
  })
})

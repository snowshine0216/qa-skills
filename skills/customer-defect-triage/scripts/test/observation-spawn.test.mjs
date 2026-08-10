import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { writeObservationSpawnManifest } from '../lib/observation-spawn.mjs'
import { createVersionBundle } from '../lib/version-bundle.mjs'
import { OBSERVATION_PROMPT_TEMPLATE } from '../lib/observation-prompt.mjs'
import { OBSERVATION_RESULT_SCHEMA_HASH } from '../lib/observation-schema.mjs'
import { sha256 } from '../lib/sha256.mjs'

const INPUT = Object.freeze({
  runId: 'run-1',
  modelCallId: 'call-1',
  issueFingerprint: 'f'.repeat(64),
  issueKey: 'BCDA-10700',
  lifecycleGeneration: 1,
  sanitizedInputRef: 'inputs/BCDA-10700.json',
  resultPath: '/tmp/validated-result.json',
  sanitizedInput: {
    issueKey: 'BCDA-10700',
    evidence: [{
      evidenceId: 'comment-1', authorKind: 'human',
      sourceKind: 'jira_comment', createdAt: '2026-08-10T00:00:00.000Z', environment: 'customer',
      excerpt: 'Reproduced in the customer environment.',
    }],
  },
  codeRevision: '4abf84845e48ad9fac30790e70fa52033685e490',
  requestedProvider: 'codex',
  requestedModel: 'gpt-5.6-terra',
  requestedReasoning: 'medium',
})

describe('writeObservationSpawnManifest', () => {
  it('creates an immutable deterministic version bundle with the fixed token limits', () => {
    const first = createVersionBundle({
      codeRevision: INPUT.codeRevision,
      reducerVersion: 'triage-reducer/v1', contractVersion: 'observation-contract/v1',
      requestedProvider: 'codex', requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium',
    })
    const second = createVersionBundle({
      codeRevision: INPUT.codeRevision,
      reducerVersion: 'triage-reducer/v1', contractVersion: 'observation-contract/v1',
      requestedProvider: 'codex', requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium',
    })

    expect(first).toEqual(second)
    expect(first).toMatchObject({ maxPromptTokens: 12000, maxResponseTokens: 2000 })
    expect(Object.isFrozen(first.outputSchema)).toBe(true)
    expect(first.promptTemplate.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(first.outputSchema.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(first.promptTemplate.sha256).toBe(sha256(OBSERVATION_PROMPT_TEMPLATE))
    expect(first.outputSchema.sha256).toBe(OBSERVATION_RESULT_SCHEMA_HASH)
  })

  it('publishes a manifest and stops without a production model call', async () => {
    const writeExclusiveJson = vi.fn(async () => undefined)
    const bundle = createVersionBundle({
      codeRevision: INPUT.codeRevision,
      reducerVersion: 'triage-reducer/v1',
      contractVersion: 'observation-contract/v1',
      requestedProvider: INPUT.requestedProvider,
      requestedModel: INPUT.requestedModel,
      requestedReasoning: INPUT.requestedReasoning,
    })

    const manifest = await writeObservationSpawnManifest(INPUT, bundle, '/tmp/observation-manifest.json', { writeExclusiveJson })

    expect(manifest).toMatchObject({
      schemaVersion: 'customer-defect-triage/observation-spawn-manifest/v1',
      status: 'awaiting_outer_orchestrator',
      resultPath: INPUT.resultPath,
      maxPromptTokens: 12000,
      maxResponseTokens: 2000,
    })
    expect(writeExclusiveJson).toHaveBeenCalledOnce()
    expect(writeExclusiveJson).toHaveBeenCalledWith('/tmp/observation-manifest.json', manifest)
  })

  it('rejects a nested credential-like excerpt before manifest publication', async () => {
    const writeExclusiveJson = vi.fn(async () => undefined)
    const bundle = createVersionBundle({
      codeRevision: INPUT.codeRevision,
      reducerVersion: 'triage-reducer/v1', contractVersion: 'observation-contract/v1',
      requestedProvider: 'codex', requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium',
    })
    const unsafe = {
      ...INPUT,
      sanitizedInput: {
        ...INPUT.sanitizedInput,
        evidence: [{ ...INPUT.sanitizedInput.evidence[0], excerpt: 'Authorization: Bearer secret-value' }],
      },
    }

    await expect(writeObservationSpawnManifest(unsafe, bundle, '/tmp/observation-manifest.json', { writeExclusiveJson }))
      .rejects.toThrow('UNSANITIZED_OBSERVATION_INPUT')
    expect(writeExclusiveJson).not.toHaveBeenCalled()
  })

  it('keeps a body-free source kind but rejects an unknown nested evidence key', async () => {
    const writeExclusiveJson = vi.fn(async () => undefined)
    const bundle = createVersionBundle({
      codeRevision: INPUT.codeRevision,
      reducerVersion: 'triage-reducer/v1', contractVersion: 'observation-contract/v1',
      requestedProvider: 'codex', requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium',
    })
    const unsafe = {
      ...INPUT,
      sanitizedInput: {
        ...INPUT.sanitizedInput,
        evidence: [{ ...INPUT.sanitizedInput.evidence[0], sourceKind: 'jira_comment', rawBody: 'forbidden' }],
      },
    }

    await expect(writeObservationSpawnManifest(unsafe, bundle, '/tmp/observation-manifest.json', { writeExclusiveJson }))
      .rejects.toThrow('UNSANITIZED_OBSERVATION_INPUT')
  })

  it('rejects an identity-like value in an otherwise allowlisted nested field', async () => {
    const writeExclusiveJson = vi.fn(async () => undefined)
    const bundle = createVersionBundle({
      codeRevision: INPUT.codeRevision,
      reducerVersion: 'triage-reducer/v1', contractVersion: 'observation-contract/v1',
      requestedProvider: 'codex', requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium',
    })
    const unsafe = {
      ...INPUT,
      sanitizedInput: {
        ...INPUT.sanitizedInput,
        evidence: [{ ...INPUT.sanitizedInput.evidence[0], evidenceId: 'person@example.com' }],
      },
    }

    await expect(writeObservationSpawnManifest(unsafe, bundle, '/tmp/observation-manifest.json', { writeExclusiveJson }))
      .rejects.toThrow('UNSANITIZED_OBSERVATION_INPUT')
  })

  it('binds every manifest join field without mutating the input and publishes only to outputPath', async () => {
    const writeExclusiveJson = vi.fn(async () => undefined)
    const input = structuredClone(INPUT)
    const before = JSON.stringify(input)
    const bundle = createVersionBundle({
      codeRevision: input.codeRevision,
      reducerVersion: 'triage-reducer/v1', contractVersion: 'observation-contract/v1',
      requestedProvider: input.requestedProvider, requestedModel: input.requestedModel, requestedReasoning: input.requestedReasoning,
    })
    const manifest = await writeObservationSpawnManifest(input, bundle, '/tmp/manifest.json', { writeExclusiveJson })

    expect(Object.keys(manifest).sort()).toEqual([
      'codeRevision', 'issueFingerprint', 'issueKey', 'lifecycleGeneration', 'maxPromptTokens', 'maxResponseTokens', 'modelCallId',
      'outputSchemaHash', 'outputSchemaId', 'prompt', 'promptHash', 'promptId', 'requestedModel', 'requestedProvider', 'requestedReasoning',
      'resultPath', 'runId', 'sanitizedInputHash', 'sanitizedInputRef', 'schemaVersion', 'status', 'versionBundleId',
    ])
    expect(manifest).toMatchObject({
      codeRevision: input.codeRevision, runId: input.runId, modelCallId: input.modelCallId, issueFingerprint: input.issueFingerprint,
      issueKey: input.issueKey, lifecycleGeneration: input.lifecycleGeneration, sanitizedInputRef: input.sanitizedInputRef,
      requestedProvider: input.requestedProvider, requestedModel: input.requestedModel, requestedReasoning: input.requestedReasoning,
      versionBundleId: bundle.versionBundleId, resultPath: input.resultPath,
    })
    expect(JSON.stringify(input)).toBe(before)
    expect(writeExclusiveJson).toHaveBeenCalledWith('/tmp/manifest.json', manifest)
  })

  it.each([
    ['bundle model mismatch', (input) => ({ input, bundle: { requestedModel: 'other-model' } })],
    ['bundle revision mismatch', (input) => ({ input, bundle: { codeRevision: 'b'.repeat(40) } })],
    ['relative manifest path', (input) => ({ input, outputPath: 'manifest.json' })],
    ['relative result path', (input) => ({ input: { ...input, resultPath: 'result.json' } })],
    ['non-positive lifecycle generation', (input) => ({ input: { ...input, lifecycleGeneration: 0 } })],
    ['prompt issue mismatch', (input) => ({ input: { ...input, issueKey: 'BCDA-10701' } })],
  ])('fails closed for %s', async (_name, mutate) => {
    const input = structuredClone(INPUT)
    const bundle = createVersionBundle({
      codeRevision: input.codeRevision,
      reducerVersion: 'triage-reducer/v1', contractVersion: 'observation-contract/v1',
      requestedProvider: input.requestedProvider, requestedModel: input.requestedModel, requestedReasoning: input.requestedReasoning,
    })
    const changed = mutate(input)
    await expect(writeObservationSpawnManifest(changed.input ?? input, { ...bundle, ...(changed.bundle ?? {}) }, changed.outputPath ?? '/tmp/manifest.json', {
      writeExclusiveJson: vi.fn(),
    })).rejects.toThrow()
  })

  it('fails closed when exclusive publication collides with an existing manifest', async () => {
    const root = await mkdtemp(join(tmpdir(), 'observation-manifest-'))
    const outputPath = join(root, 'manifest.json')
    const input = { ...INPUT, resultPath: join(root, 'validated-result.json') }
    const bundle = createVersionBundle({
      codeRevision: input.codeRevision,
      reducerVersion: 'triage-reducer/v1', contractVersion: 'observation-contract/v1',
      requestedProvider: input.requestedProvider, requestedModel: input.requestedModel, requestedReasoning: input.requestedReasoning,
    })
    await writeObservationSpawnManifest(input, bundle, outputPath)
    await expect(writeObservationSpawnManifest(input, bundle, outputPath)).rejects.toMatchObject({ code: 'EEXIST' })
  })

})

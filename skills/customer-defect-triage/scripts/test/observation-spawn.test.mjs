import { chmod, lstat, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { OBSERVATION_SPAWN_MANIFEST_KEYS, validateObservationSpawnManifest, writeObservationSpawnManifest } from '../lib/observation-spawn.mjs'
import { OBSERVATION_PROMPT_TEMPLATE } from '../lib/observation-prompt.mjs'
import { buildObservationPrompt } from '../lib/observation-prompt.mjs'
import { OBSERVATION_RESULT_SCHEMA_HASH } from '../lib/observation/schema.mjs'
import { sha256 } from '../lib/sha256.mjs'
import { canonicalJson } from '../lib/canonical-json.mjs'
import { deriveIssueFingerprint } from '../lib/source-revision.mjs'
import { OBSERVATION_INPUT as INPUT, createObservationBundle } from './observation-spawn-fixtures.mjs'
describe('writeObservationSpawnManifest', () => {
  it('exports the exact canonical manifest validator for later resume consumers', async () => {
    const manifest = await writeObservationSpawnManifest(INPUT, createObservationBundle(), '/tmp/manifest.json', { writeExclusiveJson: async () => undefined })

    expect(validateObservationSpawnManifest(manifest)).toEqual(manifest)
    expect(OBSERVATION_SPAWN_MANIFEST_KEYS).toContain('resultPath')
    expect(() => validateObservationSpawnManifest({ ...manifest, unsafe: true })).toThrow('INVALID_OBSERVATION_SPAWN_MANIFEST')
  })

  it('binds ordered unique evidence IDs and rejects a stale prompt/hash manifest', async () => {
    const manifest = await writeObservationSpawnManifest(INPUT, createObservationBundle(), '/tmp/manifest.json', { writeExclusiveJson: async () => undefined })

    expect(manifest.evidenceIds).toEqual(['comment-1'])
    expect(() => validateObservationSpawnManifest({ ...manifest, promptHash: 'a'.repeat(64) })).toThrow('INVALID_OBSERVATION_SPAWN_MANIFEST')
  })

  it('rejects a canonical prompt payload whose issue differs from its manifest', async () => {
    const manifest = await writeObservationSpawnManifest(INPUT, createObservationBundle(), '/tmp/manifest.json', { writeExclusiveJson: async () => undefined })
    const prompt = buildObservationPrompt({ ...INPUT.sanitizedInput, issueKey: 'BCDA-10701' })

    expect(() => validateObservationSpawnManifest({ ...manifest, promptId: prompt.id, prompt: prompt.prompt, promptHash: prompt.promptHash,
      sanitizedInputHash: sha256(JSON.stringify(prompt.sanitizedInput)), evidenceIds: ['comment-1'] })).toThrow('INVALID_OBSERVATION_SPAWN_MANIFEST')
  })

  it('creates an immutable deterministic version bundle with the fixed token limits', () => {
    const first = createObservationBundle()
    const second = createObservationBundle()

    expect(first).toEqual(second)
    expect(first).toMatchObject({ maxPromptTokens: 12000, maxResponseTokens: 2000 })
    expect(Object.isFrozen(first.outputSchema)).toBe(true)
    expect(first.promptTemplate.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(first.outputSchema.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(first.promptTemplate.sha256).toBe(sha256(OBSERVATION_PROMPT_TEMPLATE))
    expect(first.outputSchema.sha256).toBe(OBSERVATION_RESULT_SCHEMA_HASH)
  })
})

describe('writeObservationSpawnManifest publication', () => {
  it('publishes a manifest and stops without a production model call', async () => {
    const writeExclusiveJson = vi.fn(async () => undefined)
    const bundle = createObservationBundle()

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
    const bundle = createObservationBundle()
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
})

describe('writeObservationSpawnManifest sanitization', () => {
  it('keeps a body-free source kind but rejects an unknown nested evidence key', async () => {
    const writeExclusiveJson = vi.fn(async () => undefined)
    const bundle = createObservationBundle()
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
})

describe('writeObservationSpawnManifest bindings', () => {
  it('rejects an identity-like value in an otherwise allowlisted nested field', async () => {
    const writeExclusiveJson = vi.fn(async () => undefined)
    const bundle = createObservationBundle()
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
})

describe('writeObservationSpawnManifest binding contract', () => {
  it('binds every manifest join field without mutating the input and publishes only to outputPath', async () => {
    const writeExclusiveJson = vi.fn(async () => undefined)
    const input = structuredClone(INPUT)
    const before = JSON.stringify(input)
    const bundle = createObservationBundle(input)
    const manifest = await writeObservationSpawnManifest(input, bundle, '/tmp/manifest.json', { writeExclusiveJson })

    expect(Object.keys(manifest).sort()).toEqual([
      'codeRevision', 'evidenceIds', 'issueFingerprint', 'issueKey', 'lifecycleGeneration', 'maxPromptTokens', 'maxResponseTokens', 'modelCallId',
      'outputSchemaHash', 'outputSchemaId', 'prompt', 'promptHash', 'promptId', 'requestedModel', 'requestedProvider', 'requestedReasoning',
      'resultPath', 'runId', 'sanitizedInputHash', 'sanitizedInputRef', 'schemaVersion', 'sourceRevision', 'status', 'versionBundleId',
    ])
    expect(manifest).toMatchObject({
      codeRevision: input.codeRevision, runId: input.runId, modelCallId: input.modelCallId, issueFingerprint: input.issueFingerprint,
      issueKey: input.issueKey, sourceRevision: input.sourceRevision, lifecycleGeneration: input.lifecycleGeneration, sanitizedInputRef: input.sanitizedInputRef,
      requestedProvider: input.requestedProvider, requestedModel: input.requestedModel, requestedReasoning: input.requestedReasoning,
      versionBundleId: bundle.versionBundleId, resultPath: input.resultPath,
    })
    expect(JSON.stringify(input)).toBe(before)
    expect(manifest.issueFingerprint).toBe(deriveIssueFingerprint({ issueKey: manifest.issueKey, sourceRevision: manifest.sourceRevision, sanitizedInputHash: manifest.sanitizedInputHash }))
    expect(writeExclusiveJson).toHaveBeenCalledWith('/tmp/manifest.json', manifest)
  })

  it.each([
    ['source revision only', (manifest) => ({ ...manifest, sourceRevision: '2026-08-11T00:00:00.000Z' })],
    ['fingerprint only', (manifest) => ({ ...manifest, issueFingerprint: 'a'.repeat(64) })],
  ])('rejects %s manifest identity drift', async (_name, mutate) => {
    const manifest = await writeObservationSpawnManifest(INPUT, createObservationBundle(), '/tmp/manifest.json', { writeExclusiveJson: async () => undefined })
    expect(() => validateObservationSpawnManifest(mutate(manifest))).toThrow('INVALID_OBSERVATION_SPAWN_MANIFEST')
  })

  it('canonicalizes an offset source revision while binding the same fingerprint', async () => {
    const input = { ...INPUT, sourceRevision: '2026-08-10T08:00:00+0800' }
    input.issueFingerprint = deriveIssueFingerprint({ issueKey: input.issueKey, sourceRevision: input.sourceRevision,
      sanitizedInputHash: sha256(canonicalJson(input.sanitizedInput)) })
    const manifest = await writeObservationSpawnManifest(input, createObservationBundle(input), '/tmp/manifest.json', { writeExclusiveJson: async () => undefined })
    expect(manifest.sourceRevision).toBe('2026-08-10T00:00:00.000Z')
    expect(manifest.issueFingerprint).toBe(INPUT.issueFingerprint)
  })

  it('rejects a source revision changed without its derived fingerprint', async () => {
    await expect(writeObservationSpawnManifest({ ...INPUT, sourceRevision: '2026-08-11T00:00:00.000Z' }, createObservationBundle(), '/tmp/manifest.json', {
      writeExclusiveJson: async () => undefined,
    })).rejects.toThrow('ISSUE_FINGERPRINT_MISMATCH')
  })
})

describe('writeObservationSpawnManifest failure modes', () => {
  it.each([
    ['bundle model mismatch', (input) => ({ input, bundle: { requestedModel: 'other-model' } })],
    ['bundle revision mismatch', (input) => ({ input, bundle: { codeRevision: 'b'.repeat(40) } })],
    ['relative manifest path', (input) => ({ input, outputPath: 'manifest.json' })],
    ['relative result path', (input) => ({ input: { ...input, resultPath: 'result.json' } })],
    ['non-positive lifecycle generation', (input) => ({ input: { ...input, lifecycleGeneration: 0 } })],
    ['prompt issue mismatch', (input) => ({ input: { ...input, issueKey: 'BCDA-10701' } })],
  ])('fails closed for %s', async (_name, mutate) => {
    const input = structuredClone(INPUT)
    const bundle = createObservationBundle(input)
    const changed = mutate(input)
    await expect(writeObservationSpawnManifest(changed.input ?? input, { ...bundle, ...(changed.bundle ?? {}) }, changed.outputPath ?? '/tmp/manifest.json', {
      writeExclusiveJson: vi.fn(),
    })).rejects.toThrow()
  })

  it('fails closed when exclusive publication collides with an existing manifest', async () => {
    const root = await mkdtemp(join(tmpdir(), 'observation-manifest-'))
    const outputPath = join(root, 'manifest.json')
    const input = { ...INPUT, resultPath: join(root, 'validated-result.json') }
    const bundle = createObservationBundle(input)
    try {
      await writeObservationSpawnManifest(input, bundle, outputPath)
      await expect(writeObservationSpawnManifest(input, bundle, outputPath)).rejects.toMatchObject({ code: 'EEXIST' })
    } finally {
      await chmod(outputPath, 0o600).catch(() => undefined)
      await rm(root, { recursive: true, force: true })
    }
    await expect(lstat(root)).rejects.toMatchObject({ code: 'ENOENT' })
  })

})

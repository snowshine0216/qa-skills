import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { writeExclusiveJson, writeObservationSpawnManifest } from '../lib/observation-spawn.mjs'
import { OBSERVATION_RESULT_SCHEMA } from '../lib/observation-schema.mjs'
import { OBSERVATION_INPUT as INPUT, createObservationBundle as bundle } from './observation-spawn-fixtures.mjs'

describe('observation spawn security boundary', () => {
  it.each([
    'reasoning: hidden chain-of-thought', 'body: raw customer prose', 'body=raw', 'body : raw',
    'displayName: Jane Doe', 'display_name: Jane Doe', 'display-name=Jane Doe', 'avatar: raw identity',
    'description: raw', 'raw jira: payload', 'copied raw Jira payload', 'raw_customer=payload', 'raw customer record',
    'customer identity: Jane Doe', 'reasoning = hidden', 'chain of thought: hidden', 'private chain_of_thought follows', 'Authorization: Bearer secret', 'Bearer secret',
    'Cookie=session', 'Set-Cookie=session', 'api-key=secret', 'token: secret', 'password=secret',
    'secret: value', 'session_id=abc', 'session IDs: abc', 'api key: secret', 'https://example.invalid/path?token=secret', 'person@example.com', 'INC123456',
  ])
  ('rejects forbidden prose labels in prompt evidence: %s', async (excerpt) => {
    const input = { ...INPUT, sanitizedInput: { ...INPUT.sanitizedInput, evidence: [{ ...INPUT.sanitizedInput.evidence[0], excerpt }] } }
    await expect(writeObservationSpawnManifest(input, bundle(), '/tmp/manifest.json', { writeExclusiveJson: vi.fn() }))
      .rejects.toThrow('UNSANITIZED_OBSERVATION_INPUT')
  })

  it.each([
    'body raw payload', 'description raw payload', 'displayName Jane Doe', 'reasoning hidden rationale',
    'avatar https://example.invalid/avatar', 'password hunter2', 'token abc123', 'API_KEY abc123', 'session-id abc123',
    '- body raw payload', 'summary\n  - token abc123',
  ])('rejects contextual no-delimiter prompt fields: %s', async (excerpt) => {
    const input = { ...INPUT, sanitizedInput: { ...INPUT.sanitizedInput, evidence: [{ ...INPUT.sanitizedInput.evidence[0], excerpt }] } }
    await expect(writeObservationSpawnManifest(input, bundle(), '/tmp/manifest.json', { writeExclusiveJson: vi.fn() }))
      .rejects.toThrow('UNSANITIZED_OBSERVATION_INPUT')
  })

  it.each(['The response body was empty.', 'Reproduced in the customer environment.', 'The Jira-comment text was reviewed.'])
  ('allows legitimate prompt prose: %s', async (excerpt) => {
    const input = { ...INPUT, sanitizedInput: { ...INPUT.sanitizedInput, evidence: [{ ...INPUT.sanitizedInput.evidence[0], excerpt }] } }
    await expect(writeObservationSpawnManifest(input, bundle(), '/tmp/manifest.json', { writeExclusiveJson: vi.fn() }))
      .resolves.toMatchObject({ status: 'awaiting_outer_orchestrator' })
  })

  it('rejects a forged bundle and requires SHA-256 issue fingerprints', async () => {
    await expect(writeObservationSpawnManifest(INPUT, { ...bundle(), maxPromptTokens: 12001 }, '/tmp/manifest.json', { writeExclusiveJson: vi.fn() }))
      .rejects.toThrow('INVALID_VERSION_BUNDLE')
    await expect(writeObservationSpawnManifest({ ...INPUT, issueFingerprint: 'not-a-hash' }, bundle(), '/tmp/manifest.json', { writeExclusiveJson: vi.fn() }))
      .rejects.toThrow('INVALID_OBSERVATION_SPAWN_INPUT')
    expect(OBSERVATION_RESULT_SCHEMA).toMatchObject({
      document: { exactKeys: true, lifecycleGeneration: 'positive-safe-integer', issueFingerprint: 'sha-256' },
      sanitizer: { freeText: 'forbidden-labels-and-secret-patterns', forbiddenPattern: expect.stringContaining('reasoning'), forbiddenPatternFlags: 'i' },
    })
    expect(OBSERVATION_RESULT_SCHEMA.sanitizer.forbiddenPattern).toContain('\\b')
  })

  it.each(['write', 'file sync', 'mode', 'directory sync'])('removes only its partial final file after %s failure', async (failure) => {
    const root = await mkdtemp(join(tmpdir(), 'observation-write-failure-'))
    const path = join(root, 'manifest.json')
    const fail = async () => { throw new Error(`${failure} failure`) }
    const overrides = {
      ...(failure === 'write' ? { write: fail } : {}), ...(failure === 'file sync' ? { syncFile: fail } : {}),
      ...(failure === 'mode' ? { chmodFile: fail } : {}), ...(failure === 'directory sync' ? { syncDirectory: fail } : {}),
    }
    try {
      await expect(writeExclusiveJson(path, { ok: true }, overrides)).rejects.toThrow(`${failure} failure`)
      await expect(readFile(path, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    } finally { await rm(root, { recursive: true, force: true }) }
  })
})

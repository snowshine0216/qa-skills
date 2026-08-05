import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import {
  CALL_SEQUENCES,
  buildProfile,
  canonicalPromptBundle,
  profileSha256,
  PROFILE_IDENTITIES,
  validateProfile,
  validateProfilePromptBundle,
} from '../lib/profileContract.mjs'
import { buildGenerationPromptTemplates } from '../lib/prompts.mjs'

const root = new URL('../', import.meta.url)
const sha256 = (value) => createHash('sha256').update(value).digest('hex')

describe('profile contract', () => {
  it('pins all approved ordered call sequences and budgets', () => {
    expect(CALL_SEQUENCES).toEqual({
      'static-s4': ['coverage_spine', 'coverage_package', 'unified_audit', 'final_refactor'],
      'static-s5': ['coverage_spine', 'coverage_ledger', 'canonical_draft', 'unified_audit', 'final_refactor'],
      'static-s6': ['coverage_spine', 'coverage_ledger', 'canonical_draft', 'coverage_xf_audit', 'checkpoint_quality_audit', 'final_refactor'],
    })
    for (const [profileId, callSequence] of Object.entries(CALL_SEQUENCES)) {
      const profile = buildProfile({
        profileId,
        profileRevision: 3,
        cohortGeneration: 1,
        prompts: Object.fromEntries(callSequence.map((call) => [call, `${call} prompt`])),
        matrixRegistryBytes: Buffer.from('{"matrix_registry_version":1}\n'),
      })
      expect(profile.call_sequence).toEqual(callSequence)
      expect(profile.call_budget).toBe(callSequence.length)
    }
  })

  it('accepts a profile assembled from the pinned prompt and registry bytes', async () => {
    const prompts = JSON.parse(await readFile(new URL('../config/profile-prompts-v1.json', import.meta.url), 'utf8'))
    const registryBytes = await readFile(new URL('../config/matrix-registry-v1.json', import.meta.url))
    const profile = buildProfile({ profileId: 'static-s5', profileRevision: 3, cohortGeneration: 2, prompts, matrixRegistryBytes: registryBytes })
    expect(validateProfile(profile)).toEqual([])
    const retired = buildProfile({ profileId: 'static-s5', profileRevision: 2, cohortGeneration: 1, prompts, matrixRegistryBytes: registryBytes })
    expect(validateProfile(retired)).toContain('profile revision does not match static-s5 revision identity')
  })

  it('hashes complete prompt templates in pinned call order with unambiguous canonical framing', () => {
    const prompts = { coverage_spine: 'spine', coverage_package: 'package', unified_audit: 'audit', final_refactor: 'refactor' }
    const templates = buildGenerationPromptTemplates(CALL_SEQUENCES['static-s4'], prompts)
    const expected = Buffer.concat(CALL_SEQUENCES['static-s4'].flatMap((call) => [
      Buffer.from(`${call.length}:${call}\n`), Buffer.from(`${Buffer.byteLength(templates[call])}:${templates[call]}\n`),
    ]))
    expect(templates.coverage_spine).toContain('"coordinates"')
    expect(templates.coverage_spine).toContain('"risks"')
    expect(canonicalPromptBundle(CALL_SEQUENCES['static-s4'], templates)).toEqual(expected)
    expect(sha256(canonicalPromptBundle(CALL_SEQUENCES['static-s4'], templates))).not.toBe(
      sha256(canonicalPromptBundle([...CALL_SEQUENCES['static-s4']].reverse(), templates)),
    )
  })

  it('changes the prompt-bundle digest for a contract-field rename and rejects the drift against revision 3', async () => {
    const prompts = JSON.parse(await readFile(new URL('../config/profile-prompts-v1.json', import.meta.url), 'utf8'))
    const registryBytes = await readFile(new URL('../config/matrix-registry-v1.json', import.meta.url))
    const templates = buildGenerationPromptTemplates(CALL_SEQUENCES['static-s4'], prompts)
    const driftedTemplates = {
      ...templates,
      coverage_spine: templates.coverage_spine.replace('"coordinates"', '"authoritative_coordinates"'),
    }
    const pinned = buildProfile({
      profileId: 'static-s4', profileRevision: 3, cohortGeneration: 1, prompts, matrixRegistryBytes: registryBytes,
    })
    const drifted = buildProfile({
      profileId: 'static-s4', profileRevision: 3, cohortGeneration: 1, prompts,
      promptTemplates: driftedTemplates, matrixRegistryBytes: registryBytes,
    })
    expect(drifted.prompt_bundle_sha256).not.toBe(pinned.prompt_bundle_sha256)
    expect(validateProfile(drifted)).toContain('prompt bundle digest does not match static-s4 revision identity')
    expect(validateProfilePromptBundle(pinned, driftedTemplates))
      .toContain('runtime prompt template bundle digest mismatch')
  })

  it('rejects profile mutation and invalid revision or generation identity', () => {
    const profile = buildProfile({
      profileId: 'static-s4', profileRevision: 3, cohortGeneration: 1,
      prompts: { coverage_spine: 'spine', coverage_package: 'package', unified_audit: 'audit', final_refactor: 'refactor' },
      matrixRegistryBytes: Buffer.from('{"matrix_registry_version":1}\n'),
    })
    expect(profile.profile_sha256).toBe(profileSha256(profile))
    expect(validateProfile({ ...profile, call_budget: 5 })).toContain('call budget must equal call sequence length')
    expect(validateProfile({ ...profile, call_sequence: [...profile.call_sequence].reverse() })).toContain('call sequence does not match static-s4')
    expect(validateProfile({ ...profile, profile_revision: 0 })).toContain('profile revision must be a positive integer')
    expect(validateProfile({ ...profile, cohort_generation: 0 })).toContain('cohort generation must be a positive integer')
    expect(validateProfile({ ...profile, profile_sha256: '0'.repeat(64) })).toContain('profile digest mismatch')
    const forged = { ...profile, prompt_bundle_sha256: 'a'.repeat(64), matrix_registry_sha256: 'b'.repeat(64) }
    forged.profile_sha256 = profileSha256(forged)
    expect(validateProfile(forged)).toContain('prompt bundle digest does not match static-s4 revision identity')
    expect(validateProfile(forged)).toContain('matrix registry digest does not match static-s4 revision identity')
    expect(validateProfile({ ...profile, unexpected: true, profile_sha256: profileSha256({ ...profile, unexpected: true }) }))
      .toContain('profile contains unexpected fields')
    expect(Object.isFrozen(profile.call_sequence)).toBe(true)
    expect(PROFILE_IDENTITIES['static-s4'].profile_revision).toBe(3)
  })

  it('binds the committed template and baseline identities without absolute paths', async () => {
    const baselines = JSON.parse(await readFile(new URL('fixtures/baselines.json', root), 'utf8'))
    const template = await readFile(new URL('templates/qa-plan-coverage-boilerplate.md', root))
    expect(baselines.template.sha256).toBe(sha256(template))
    expect(baselines.template.sha256).toBe('7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2')
    for (const baseline of baselines.artifacts) {
      const bytes = await readFile(new URL(`fixtures/${baseline.path}`, root))
      expect(sha256(bytes)).toBe(baseline.sha256)
      expect(baseline.path).not.toContain('/Users/')
    }
  })
})

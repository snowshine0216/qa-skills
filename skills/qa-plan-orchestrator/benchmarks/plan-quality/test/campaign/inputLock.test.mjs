import { describe, expect, it } from 'vitest'
import { createInputLock } from '../../lib/campaign/inputLock.mjs'
import { createApprovedInputReader } from '../../lib/campaign/approvedInputs.mjs'

const digest = 'a'.repeat(64)
const names = ['jira', 'github', 'confluence', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge']
const lock = () => ({ case_id: 'BCVE-6124', lane: 'design_shadow', frozen_root: '/frozen', families: Object.fromEntries(names.map(name => [name, { status: 'frozen', files: [{ path: `${name}.json`, sha256: digest }] }])), github: { search_ledger: [{ key: 'BCVE-6124' }], included_ledger: [{ key: 'BCVE-6124', pr: 7, fetch_status: 'complete' }], excluded_ledger: [] }, labels: ['design_shadow'], figma: { digests: [digest] } })
const verifier = overrides => createInputLock({ allowLegacyFixture: true, verifyFrozenFile: async row => ({ ok: true, contained: true, root: row.root, path: row.path, sha256: row.sha256 }), verifyGithubPartition: async ({ root }) => ({ ok: true, root }), scanAnswerSets: async ({ root }) => ({ ok: true, root, answer_sets_present: false }), ...overrides })

describe('input lock', () => {
  it('requires a schema-v2 portable corpus lock in production', async () => {
    const production = createInputLock({ verifyFrozenFile: async () => ({ ok: true }), verifyGithubPartition: async () => ({ ok: true }), scanAnswerSets: async () => ({ ok: true }) })
    await expect(production.validate(lock())).resolves.toMatchObject({ ok: false, failures: ['schema v2 lock is required'] })
    const lane = lock(); lane.families = Object.fromEntries(Object.entries(lane.families).map(([name, value]) => [name, { ...value, files: value.files.map(file => ({ ...file, path: `campaigns/golden-backtest-v1/frozen-inputs/${file.path}` })) }]))
    const v2 = { schema_version: 2, kind: 'qpo-portable-frozen-input-lock', campaign_id: 'golden-backtest-v1', frozen_root: 'campaigns/golden-backtest-v1/frozen-inputs', cases: { [lane.case_id]: { lanes: { [lane.lane]: lane } } } }
    const validated = createInputLock({ repositoryRoot: '/repo', verifyFrozenFile: async row => ({ ok: true, contained: true, root: row.root, path: row.path, sha256: row.sha256 }), verifyGithubPartition: async ({ root }) => ({ ok: true, root }), scanAnswerSets: async ({ root }) => ({ ok: true, root, answer_sets_present: false }), verifyPortableCorpus: async () => ({ ok: true, treeDigest: digest }) })
    await expect(validated.validate(v2)).resolves.toMatchObject({ ok: true, corpus: { treeDigest: digest } })
    const invalidGithub = structuredClone(v2); invalidGithub.cases['BCVE-6124'].lanes.design_shadow.github.included_ledger = []
    await expect(validated.validate(invalidGithub)).resolves.toMatchObject({ ok: false, failures: expect.arrayContaining(['GitHub partition is incomplete']) })
    const answerSets = createInputLock({ repositoryRoot: '/repo', verifyFrozenFile: async row => ({ ok: true, contained: true, root: row.root, path: row.path, sha256: row.sha256 }), verifyGithubPartition: async ({ root }) => ({ ok: true, root }), scanAnswerSets: async ({ root }) => ({ ok: true, root, answer_sets_present: true }), verifyPortableCorpus: async () => ({ ok: true, treeDigest: digest }) })
    await expect(answerSets.validate(v2)).resolves.toMatchObject({ ok: false, failures: expect.arrayContaining(['answer-set scanner rejected frozen root']) })
  })
  it('reads one immutable approved lock snapshot only after its issued receipt and identity validate', async () => {
    const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'design_shadow', trial: 1, attempt: 1 }
    const value = lock(); Object.assign(value, { manifest_ledger: [{ trial: 1, manifest_path: '/frozen/manifest-1.json', manifest_digest: 'd'.repeat(64) }, { trial: 2, manifest_path: '/frozen/manifest-2.json', manifest_digest: 'c'.repeat(64) }], as_of: '2026-01-01T00:00:00.000Z', qpo_commit: 'a'.repeat(40), knowledge_root: '/frozen/knowledge', knowledge_digest: 'e'.repeat(64), knowledge_provenance_id: 'knowledge-1' })
    const bytes = Buffer.from(JSON.stringify(value))
    const digest = 'b'.repeat(64)
    const receipt = { schema_version: 1, issuer: 'plan-quality-node-lock', campaign: identity.campaign, path: '/out/inputs.lock.json', digest, status: 'issued', no_replace: true }
    const fs = { readFile: async path => path === '/out/inputs.lock.json' ? bytes : Buffer.from(JSON.stringify(receipt)) }
    const reader = createApprovedInputReader({ fs, hashBytes: value => value.equals(bytes) ? digest : 'c'.repeat(64), validateInputLock: async value => ({ ok: value.case_id === identity.case_id }), allowLegacyFixture: true })
    const approved = await reader.readApprovedInputs({ lockPath: '/out/inputs.lock.json', receiptPath: '/out/inputs.lock.json.receipt.json', identity })
    expect(approved).toMatchObject({ lockBytes: bytes, lockDigest: digest, lane: expect.objectContaining({ case_id: identity.case_id, lane: identity.lane }) })
    expect(Object.isFrozen(approved)).toBe(true)
    expect(Object.isFrozen(approved.lock)).toBe(true)
    expect(approved.lane.manifest_path).toBe('/frozen/manifest-1.json')
  })

  it('requires exactly one digest-bound manifest row for the requested trial', async () => {
    const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'design_shadow', trial: 2, attempt: 1 }
    const value = Object.assign(lock(), { manifest_ledger: [{ trial: 1, manifest_path: '/frozen/one.json', manifest_digest: 'd'.repeat(64) }], as_of: '2026-01-01T00:00:00.000Z', qpo_commit: 'a'.repeat(40), knowledge_root: '/frozen/knowledge', knowledge_digest: 'e'.repeat(64), knowledge_provenance_id: 'knowledge-1' })
    const bytes = Buffer.from(JSON.stringify(value)); const digest = 'b'.repeat(64)
    const receipt = { schema_version: 1, issuer: 'plan-quality-node-lock', campaign: identity.campaign, path: '/out/inputs.lock.json', digest, status: 'issued', no_replace: true }
    const reader = createApprovedInputReader({ fs: { readFile: async path => path === '/out/inputs.lock.json' ? bytes : Buffer.from(JSON.stringify(receipt)) }, hashBytes: value => value.equals(bytes) ? digest : 'c'.repeat(64), validateInputLock: async () => ({ ok: true }), allowLegacyFixture: true })
    await expect(reader.readApprovedInputs({ lockPath: '/out/inputs.lock.json', receiptPath: '/out/inputs.lock.json.receipt.json', identity })).rejects.toThrow(/exact trial manifest ledger/i)
  })

  it('fails closed on forged approval receipts, changed lock bytes, foreign coordinates, and invalid locks', async () => {
    const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'design_shadow', trial: 1, attempt: 1 }
    const bytes = Buffer.from(JSON.stringify(lock()))
    const receipt = { schema_version: 1, issuer: 'forged', campaign: identity.campaign, path: '/out/inputs.lock.json', digest: 'b'.repeat(64), status: 'issued', no_replace: true }
    const fs = { readFile: async path => path === '/out/inputs.lock.json' ? bytes : Buffer.from(JSON.stringify(receipt)) }
    const reader = createApprovedInputReader({ fs, hashBytes: () => 'a'.repeat(64), validateInputLock: async () => ({ ok: false }), allowLegacyFixture: true })
    await expect(reader.readApprovedInputs({ lockPath: '/out/inputs.lock.json', receiptPath: '/out/inputs.lock.json.receipt.json', identity })).rejects.toThrow('approved input receipt')
  })
  it('accepts frozen and justified N/A families with lane/case-aware design rules', async () => {
    const cutoff = lock()
    cutoff.case_id = 'BCVE-6124'; cutoff.lane = 'cutoff_clean'; cutoff.labels = ['cutoff_clean']
    cutoff.families.confluence = { status: 'not_applicable', reason: 'current design is excluded from cutoff_clean' }
    cutoff.families.figma = { status: 'not_applicable', reason: 'current design is excluded from cutoff_clean' }
    cutoff.figma = { digests: [] }
    await expect(verifier().validate(cutoff)).resolves.toMatchObject({ ok: true })

    const seOnly = lock()
    seOnly.case_id = 'BCFR-4963'; seOnly.lane = 'design_shadow'
    seOnly.families.figma = { status: 'not_applicable', reason: 'BCFR-4963 has no approved Figma source' }
    seOnly.figma = { digests: [] }
    await expect(verifier().validate(seOnly)).resolves.toMatchObject({ ok: true })
  })

  it('accepts a canonical lock only when its required design evidence is frozen', async () => {
    const canonical = lock()
    canonical.lane = 'canonical'
    canonical.labels = ['canonical']
    canonical.design_evidence = 'required'

    await expect(verifier().validate(canonical)).resolves.toMatchObject({ ok: true })

    for (const family of ['confluence', 'figma']) {
      const missing = structuredClone(canonical)
      missing.families[family] = { status: 'not_applicable', reason: 'required design source is missing' }
      if (family === 'figma') missing.figma = { digests: [] }
      await expect(verifier().validate(missing)).resolves.toMatchObject({ ok: false })
    }
  })

  it('fails closed on unknown, invalid, unjustified N/A, or missing required shadow design', async () => {
    for (const mutate of [
      value => { value.families.capability = { status: 'unknown' } },
      value => { value.families.capability = { status: 'invalid', reason: 'fetch failed' } },
      value => { value.families.capability = { status: 'not_applicable' } },
      value => { value.case_id = 'BCVE-6124'; value.lane = 'design_shadow'; value.families.confluence = { status: 'not_applicable', reason: 'missing' } },
    ]) {
      const value = lock(); value.case_id = 'BCVE-6124'; value.lane = 'design_shadow'; mutate(value)
      await expect(verifier().validate(value)).resolves.toMatchObject({ ok: false })
    }
  })

  it('requires trusted file hashes, a complete partition, and a scanner receipt', async () => {
    await expect(verifier().validate(lock())).resolves.toMatchObject({ ok: true })
    await expect(verifier({ verifyFrozenFile: async () => ({ ok: true, path: 'jira.json', sha256: 'c'.repeat(64) }) }).validate(lock())).resolves.toMatchObject({ ok: false })
    await expect(verifier({ scanAnswerSets: async () => ({ ok: true, answer_sets_present: true }) }).validate(lock())).resolves.toMatchObject({ ok: false })
  })

  it('rejects incomplete/fetch-failed GitHub partitions without trusting booleans', async () => {
    const failed = lock(); failed.github.included_ledger[0].fetch_status = 'fetch_failed'
    await expect(verifier().validate(failed)).resolves.toMatchObject({ ok: false })
    const missing = lock(); missing.github.included_ledger = []
    await expect(verifier().validate(missing)).resolves.toMatchObject({ ok: false })
    const excluded = lock(); excluded.github.included_ledger = []; excluded.github.excluded_ledger = [{ key: 'BCVE-6124', disposition: 'excluded_fetch_failed' }]
    await expect(verifier().validate(excluded)).resolves.toMatchObject({ ok: false })
  })

  it('rejects a verifier receipt rooted outside frozen inputs and unknown families', async () => {
    await expect(verifier({ scanAnswerSets: async () => ({ ok: true, root: '/other', answer_sets_present: false }) }).validate(lock())).resolves.toMatchObject({ ok: false })
    const unknown = lock(); unknown.families.unknown = { status: 'frozen', files: [{ path: 'unknown', sha256: digest }] }
    await expect(verifier().validate(unknown)).resolves.toMatchObject({ ok: false })
  })

  it('rejects duplicate or surplus GitHub dispositions', async () => {
    const duplicate = lock(); duplicate.github.excluded_ledger.push({ key: 'BCVE-6124', disposition: 'excluded_defect' })
    await expect(verifier().validate(duplicate)).resolves.toMatchObject({ ok: false })
  })

  it('accepts catalog searches with zero matches, multiple candidates, and multi-key PRs', async () => {
    const value = lock()
    value.github = { search_ledger: [{ key: 'BCVE-6124', status: 'complete', candidateIds: [] }, { key: 'BCFR-4963', status: 'complete', candidateIds: ['7', '8'] }, { key: 'BCED-5432', status: 'complete', candidateIds: ['8'] }], included_ledger: [{ id: '7', fetchStatus: { metadataDigest: digest, diffDigest: digest } }], excluded_ledger: [{ id: '8', disposition: 'open_non_citable' }] }
    await expect(verifier().validate(value)).resolves.toMatchObject({ ok: true })
  })

  it('requires nonempty Figma digests bound to verified Figma files', async () => {
    const empty = lock(); empty.figma.digests = []
    await expect(verifier().validate(empty)).resolves.toMatchObject({ ok: false })
    const wrong = lock(); wrong.figma.digests = ['c'.repeat(64)]
    await expect(verifier().validate(wrong)).resolves.toMatchObject({ ok: false })
  })
})

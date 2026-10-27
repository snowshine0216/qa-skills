import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { promoteDraft } from '../../lib/analyze/promoteDraft.mjs'
import { automationRequirementsPath, contractDraftPath, contractPath } from '../../lib/contract/paths.mjs'
import { additionalRequirement, correctedExtraction, normalizationFixture, writeNormalizationDraft } from './fixtures/normalizationRecovery.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { writeDraft } from './writeDraft.mjs'
import { writeExtract } from './writeExtract.mjs'

let dir
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'wdio-normalization-recovery-')) })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

describe('normalization commits only with a promoted contract', () => {
  it('permits correcting source title and references after invalid config_path rejection', async () => {
    const fixture = await normalizationFixture(dir)
    await writeNormalizationDraft(fixture, { ...fixture.contract, config_path: '../outside' })
    const rejected = await promoteDraft(fixture)
    expect(rejected.ok).toBe(false)
    expect(rejected.errors.join('\n')).toMatch(/config_path/)
    expect(await readJson(contractPath(dir))).toBeNull()
    const corrected = correctedExtraction(fixture)
    await writeNormalizationDraft(fixture, corrected.contract, corrected.normalized)
    const accepted = await promoteDraft(fixture)
    expect(accepted.errors || []).toEqual([])
    expect(accepted.ok).toBe(true)
    expect(await readJson(automationRequirementsPath(dir))).toEqual(corrected.normalized)
    expect(await readJson(contractPath(dir))).toEqual(accepted.value)
  })

  it.each(['config_path', 'coverage'])('leaves no accepted normalization after rejected %s', async failure => {
    const fixture = await normalizationFixture(dir)
    const invalid = failure === 'config_path'
      ? { ...fixture.contract, config_path: '../outside' }
      : { ...fixture.contract, coverage_map: [] }
    await writeNormalizationDraft(fixture, invalid)
    expect((await promoteDraft(fixture)).ok).toBe(false)
    expect(await readJson(automationRequirementsPath(dir))).toBeNull()
    expect(await readJson(contractPath(dir))).toBeNull()
    expect(await readJson(contractDraftPath(dir))).toEqual(invalid)
  })
})

describe('accepted source normalization stays immutable', () => {
  it('preserves accepted requirements and contract bytes when an additive draft is rejected', async () => {
    const fixture = await normalizationFixture(dir)
    await writeNormalizationDraft(fixture)
    expect((await promoteDraft(fixture)).ok).toBe(true)
    const baseline = await readFile(automationRequirementsPath(dir))
    const accepted = await readFile(contractPath(dir))
    const added = additionalRequirement(fixture)
    await writeNormalizationDraft(fixture, { ...added.contract, config_path: '../outside' }, added.normalized)
    expect((await promoteDraft(fixture)).ok).toBe(false)
    expect(await readFile(automationRequirementsPath(dir))).toEqual(baseline)
    expect(await readFile(contractPath(dir))).toEqual(accepted)
  })

  it.each(['title', 'reference'])('keeps an accepted source %s immutable', async field => {
    const fixture = await normalizationFixture(dir)
    await writeNormalizationDraft(fixture)
    expect((await promoteDraft(fixture)).ok).toBe(true)
    const before = await readFile(automationRequirementsPath(dir))
    const corrected = correctedExtraction(fixture)
    const contract = field === 'title' ? corrected.contract : fixture.contract
    const normalized = field === 'title'
      ? { ...corrected.normalized, source_refs: fixture.normalized.source_refs }
      : { ...fixture.normalized, source_refs: corrected.normalized.source_refs }
    await writeNormalizationDraft(fixture, contract, normalized)
    const result = await promoteDraft(fixture)
    expect(result.errors.join('\n')).toMatch(/normalized source requirement .* changed/)
    expect(await readFile(automationRequirementsPath(dir))).toEqual(before)
  })
})

describe('normalization remains repairable until contract publication', () => {
  it('reports a planning gap while keeping the extraction repairable for a later successful draft', async () => {
    const fixture = await normalizationFixture(dir)
    await writeNormalizationDraft(fixture, { outcome: 'planning_gap' }, {
      ...fixture.normalized, gaps: ['No deterministic fixture is available.'],
    })
    expect(await promoteDraft(fixture)).toEqual({
      ok: false, gap: true, errors: ['Planning gap: No deterministic fixture is available.'],
    })
    expect(await readJson(automationRequirementsPath(dir))).toBeNull()
    expect(await readJson(contractPath(dir))).toBeNull()
    const corrected = correctedExtraction(fixture)
    await writeNormalizationDraft(fixture, corrected.contract, corrected.normalized)
    expect((await promoteDraft(fixture)).ok).toBe(true)
  })

  it('does not accept normalization if writing the promoted contract fails', async () => {
    const fixture = await normalizationFixture(dir)
    await writeNormalizationDraft(fixture)
    await mkdir(contractPath(dir))
    await expect(promoteDraft(fixture)).rejects.toMatchObject({ code: 'EISDIR' })
    expect(await readJson(automationRequirementsPath(dir))).toBeNull()
  })
})

describe('normalization recovery preserves versioned promotion', () => {
  it('retains verified v3 claims after a late claim-expectation rejection and repair', async () => {
    const fixture = await normalizationFixture(dir, { verified: true })
    const invalid = structuredClone(fixture.contract)
    invalid.selected_cases[0].procedure.steps[0].expected = 'An invented stamp'
    await writeNormalizationDraft(fixture, invalid)
    const result = await promoteDraft(fixture)
    expect(result.errors.join('\n')).toMatch(/expected must equal source expected/)
    expect(await readJson(automationRequirementsPath(dir))).toBeNull()
    expect(await readJson(contractPath(dir))).toBeNull()
    await writeNormalizationDraft(fixture)
    expect((await promoteDraft(fixture)).ok).toBe(true)
    const accepted = await readJson(automationRequirementsPath(dir))
    expect(accepted.clarification_requirements).toEqual(fixture.input.enrichment.requirements)
    expect(accepted.clarification_requirements[0].steps[0].claim_keys).toEqual(['clk_widget_1'])
    expect((await readJson(contractPath(dir))).clarification_sha256).toBe(fixture.input.clarification_sha256)
  })

  it('keeps historical v1 promotion independent of an unused normalization baseline', async () => {
    const contract = loadContractFixture('tc-shape')
    await writeDraft(dir, contract)
    await writeExtract(dir, contract)
    await writeFile(automationRequirementsPath(dir), '{unused broken normalization')
    const result = await promoteDraft({ runDir: dir, feature: 'BCIN-9122' })
    expect(result.ok).toBe(true)
    expect(await readFile(automationRequirementsPath(dir), 'utf8')).toBe('{unused broken normalization')
  })
})

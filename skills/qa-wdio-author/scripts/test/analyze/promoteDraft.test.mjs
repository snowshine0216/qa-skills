import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { contractDraftPath, contractPath } from '../../lib/contract/paths.mjs'
import { promoteDraft } from '../../lib/analyze/promoteDraft.mjs'
import { cloneJson, loadContractFixture } from '../contract/loadFixture.mjs'
import { writeDraft } from './writeDraft.mjs'
import { writeExtract } from './writeExtract.mjs'
import { writeSourceRequirements } from './writeSourceRequirements.mjs'

const FEATURES = Object.freeze({
  'tc-shape': 'BCIN-9122',
  'path-shape': 'BCIN-9122',
  'prose-shape': 'FEAT-SYN',
})

describe('promoteDraft', () => {
  let runDir

  afterEach(() => {
    if (runDir) rmSync(runDir, { recursive: true, force: true })
  })

  it.each(['tc-shape', 'path-shape', 'prose-shape'])(
    'promotes a valid %s fixture and keeps the draft',
    async (name) => {
      runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-promote-'))
      const fixture = loadContractFixture(name)
      await writeDraft(runDir, fixture)
      await writeExtract(runDir, fixture)
      const result = await promoteDraft({ runDir, feature: FEATURES[name] })
      expect(result.ok).toBe(true)
      expect(result.value.version).toBe(fixture.version)
      expect(await readJson(contractPath(runDir))).toEqual(result.value)
      expect(await readJson(contractDraftPath(runDir))).toEqual(fixture)
    },
  )

  it('does not promote an extra-key draft', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-promote-extra-'))
    await writeDraft(runDir, loadContractFixture('extra-key'))
    const result = await promoteDraft({ runDir, feature: 'BCIN-9122' })
    expect(result).toEqual({ ok: false, errors: ['unknown contract keys: notes'] })
    expect(existsSync(contractPath(runDir))).toBe(false)
    expect(await readJson(contractDraftPath(runDir))).toEqual(loadContractFixture('extra-key'))
  })

  it('does not promote an invalid-path draft', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-promote-path-'))
    await writeDraft(runDir, loadContractFixture('invalid-path'))
    const result = await promoteDraft({ runDir, feature: 'BCIN-9122' })
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('spec_paths[1] must stay under tests/wdio/')
    expect(existsSync(contractPath(runDir))).toBe(false)
  })

  it('does not promote a schema-valid draft that disagrees 1:1 with the extract', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-promote-mismatch-'))
    const fixture = loadContractFixture('tc-shape')
    await writeDraft(runDir, fixture)
    await writeExtract(runDir, {
      selected_cases: [{ purpose: 'other purpose', objects: ['SQL View report'] }],
    })
    const result = await promoteDraft({ runDir, feature: 'BCIN-9122' })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/purpose does not match extract/)
    expect(existsSync(contractPath(runDir))).toBe(false)
  })

  it('does not promote when the extract is missing', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-promote-no-extract-'))
    await writeDraft(runDir, loadContractFixture('tc-shape'))
    const result = await promoteDraft({ runDir, feature: 'BCIN-9122' })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/extract is missing/i)
    expect(existsSync(contractPath(runDir))).toBe(false)
  })

  it('promotes a v2 actionable draft when persisted source requirements match', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-promote-v2-'))
    const fixture = loadContractFixture('v2-actionable')
    await writeDraft(runDir, fixture)
    await writeSourceRequirements(runDir, fixture.requirements)
    const result = await promoteDraft({ runDir, feature: 'BCIN-9122' })
    expect(result.ok).toBe(true)
    expect(result.value.version).toBe('wdio-author-contract/v2')
    expect(await readJson(contractPath(runDir))).toEqual(result.value)
    expect(await readJson(contractDraftPath(runDir))).toEqual(fixture)
  })

  it('promotes a v3 draft when claim_key procedure expected equals source expected', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-promote-v3-'))
    const fixture = loadContractFixture('v3-actionable')
    await writeDraft(runDir, fixture)
    await writeSourceRequirements(runDir, [{
      ...fixture.requirements[0],
      steps: [{
        ...fixture.requirements[0].steps[0],
        claim_keys: ['clk_widget_1'],
      }],
    }])
    const result = await promoteDraft({ runDir, feature: 'FEAT-1' })
    expect(result.ok).toBe(true)
    expect(result.value.version).toBe('wdio-author-contract/v3')
    expect(result.value.clarification_sha256).toBe(fixture.clarification_sha256)
  })

  it('does not promote a v3 draft whose claim_key expected diverges from source', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-promote-v3-expected-'))
    const fixture = cloneJson(loadContractFixture('v3-actionable'))
    fixture.selected_cases[0].procedure.steps[0].expected = 'a different expected'
    await writeDraft(runDir, fixture)
    await writeSourceRequirements(runDir, [{
      ...fixture.requirements[0],
      steps: [{
        ...fixture.requirements[0].steps[0],
        claim_keys: ['clk_widget_1'],
      }],
    }])
    const result = await promoteDraft({ runDir, feature: 'FEAT-1' })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/expected must equal source expected/)
  })

  it('does not promote a v2 draft that drops a persisted QPO source id', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-promote-v2-drop-'))
    const fixture = cloneJson(loadContractFixture('v2-actionable'))
    await writeDraft(runDir, fixture)
    await writeSourceRequirements(runDir, [
      { id: 'req_aaaaaaa1' },
      ...fixture.requirements,
    ])
    const result = await promoteDraft({ runDir, feature: 'BCIN-9122' })
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'source requirement req_aaaaaaa1 is missing from contract.requirements',
    )
    expect(existsSync(contractPath(runDir))).toBe(false)
  })

  it('does not promote a v2 draft with a duplicate coverage row', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-promote-v2-dup-'))
    const fixture = cloneJson(loadContractFixture('v2-actionable'))
    fixture.coverage_map = [fixture.coverage_map[0], { ...fixture.coverage_map[0] }]
    await writeDraft(runDir, fixture)
    await writeSourceRequirements(runDir, fixture.requirements)
    const result = await promoteDraft({ runDir, feature: 'BCIN-9122' })
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'coverage_map[1] duplicates requirement_id operator-request-04',
    )
    expect(existsSync(contractPath(runDir))).toBe(false)
  })

  it('does not promote a v2 draft with a dangling coverage target or unknown case id', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-promote-v2-dangle-'))
    const dangling = cloneJson(loadContractFixture('v2-actionable'))
    dangling.coverage_map = [
      ...dangling.coverage_map,
      {
        requirement_id: 'req_deadbeef',
        disposition: 'deferred',
        case_ids: [],
        evidence_refs: [],
        rationale: 'unknown leftover',
      },
    ]
    await writeDraft(runDir, dangling)
    await writeSourceRequirements(runDir, dangling.requirements)
    const danglingResult = await promoteDraft({ runDir, feature: 'BCIN-9122' })
    expect(danglingResult.ok).toBe(false)
    expect(danglingResult.errors).toContain(
      'coverage_map[1].requirement_id is not in requirements',
    )
    expect(existsSync(contractPath(runDir))).toBe(false)

    const unknownCase = cloneJson(loadContractFixture('v2-actionable'))
    unknownCase.coverage_map = [{ ...unknownCase.coverage_map[0], case_ids: ['TC-MISSING'] }]
    await writeDraft(runDir, unknownCase)
    await writeSourceRequirements(runDir, unknownCase.requirements)
    const unknownResult = await promoteDraft({ runDir, feature: 'BCIN-9122' })
    expect(unknownResult.ok).toBe(false)
    expect(unknownResult.errors).toContain(
      'coverage_map[0].case_ids[0] is not in selected_cases',
    )
    expect(existsSync(contractPath(runDir))).toBe(false)
  })
})

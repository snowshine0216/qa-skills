import { describe, expect, it } from 'vitest'
import { mandatoryOutputsFor, validateOutputSet } from '../lib/artifactContracts.mjs'
import { buildGenerationPrompt, buildGenerationPromptTemplates } from '../lib/prompts.mjs'
import { CALL_SEQUENCES } from '../lib/profileContract.mjs'
import { inputPathsForResponsibility } from '../lib/sourceInputContract.mjs'

const identity = Object.freeze({
  profile_id: 'static-s6', profile_revision: 3, cohort_generation: 1,
  profile_sha256: 'a'.repeat(64), trial_id: 'trial-1', sequence_index: 0,
})

const manifestFor = (responsibility) => ({
  call_manifest_schema_version: 1, ...identity, responsibility, call_budget: 6,
  run_dir: '/tmp/qpo-v6/trial-1',
  input_paths: [{ path: 'source_snapshot.json', sha256: 'b'.repeat(64) }],
  output_paths: mandatoryOutputsFor(responsibility),
})

const artifactFrom = (prompt, name) => {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = prompt.match(new RegExp(`BEGIN EXACT OUTPUT: ${escaped}\\n([\\s\\S]*?)\\nEND EXACT OUTPUT: ${escaped}`))
  if (!match) throw new Error(`missing exact output shape for ${name}`)
  return name.endsWith('.json') ? JSON.parse(match[1]) : match[1]
}

const outputsFrom = (prompt, responsibility) => Object.fromEntries(
  mandatoryOutputsFor(responsibility).map((name) => [name, artifactFrom(prompt, name)]),
)

const rename = (value, from, to) => {
  const clone = structuredClone(value)
  clone[to] = clone[from]
  delete clone[from]
  return clone
}

describe('profile-bound generation prompts', () => {
  it('keeps responsibility input declarations immutable', () => {
    const paths = inputPathsForResponsibility('coverage_spine', 'static-s4')
    expect(Object.isFrozen(paths)).toBe(true)
    expect(() => paths.splice(0, 1)).toThrow()
    expect(inputPathsForResponsibility('coverage_spine', 'static-s4')).toContain('source_snapshot.json')
  })

  it.each(Object.values(CALL_SEQUENCES).flat().filter((value, index, all) => all.indexOf(value) === index))(
    'renders minimal exact %s outputs that pass the real output-set validator',
    (responsibility) => {
      const manifest = manifestFor(responsibility)
      const prompt = buildGenerationPrompt({ basePrompt: `Perform ${responsibility}.`, manifest })
      expect(validateOutputSet(manifest, outputsFrom(prompt, responsibility))).toEqual([])
      for (const name of manifest.output_paths) expect(prompt).toContain(`/tmp/qpo-v6/trial-1/${name}`)
    },
  )

  it('renders the exact coverage-spine roots, risk enum, arrays, and canonical source references', () => {
    const manifest = manifestFor('coverage_spine')
    const prompt = buildGenerationPrompt({ basePrompt: 'Build coverage.', manifest })
    const spine = artifactFrom(prompt, 'coverage_spine.json')
    expect(spine).toMatchObject({
      coverage_spine_schema_version: 1,
      coordinates: [{
        coordinate_id: expect.any(String), risk_ids: [expect.any(String)],
        source_refs: ['sources/context/jira_issue_BCIN-8194.md#AC-1'],
        declared_interactions: [], boundary_values: [],
      }],
      risks: [{
        risk_id: expect.any(String), priority: 'P1', statement: expect.any(String),
        source_refs: ['sources/context/jira_issue_BCIN-8194.md#AC-1'],
      }],
    })
    expect(prompt).toContain('priority MUST be exactly one of: P0 | P1 | P2 | P3')
    expect(spine).not.toHaveProperty('authoritative_coordinates')
    expect(spine).not.toHaveProperty('risk_catalog')
    expect(prompt).toContain('authoritative_coordinates and risk_catalog are forbidden aliases')
  })

  it.each([
    ['coordinates', 'authoritative_coordinates', /coordinates/],
    ['risks', 'risk_catalog', /risks/],
  ])('rejects the coverage-spine %s alias %s', (field, alias, expected) => {
    const manifest = manifestFor('coverage_spine')
    const outputs = outputsFrom(buildGenerationPrompt({ basePrompt: 'Build coverage.', manifest }), 'coverage_spine')
    outputs['coverage_spine.json'] = rename(outputs['coverage_spine.json'], field, alias)
    expect(validateOutputSet(manifest, outputs).join('\n')).toMatch(expected)
  })

  it('rejects object-valued, empty, or locator-free source refs and malformed spine risks', () => {
    const manifest = manifestFor('coverage_spine')
    const prompt = buildGenerationPrompt({ basePrompt: 'Build coverage.', manifest })
    const outputs = outputsFrom(prompt, 'coverage_spine')
    const mutate = (change) => ({ ...outputs, 'coverage_spine.json': change(structuredClone(outputs['coverage_spine.json'])) })
    expect(validateOutputSet(manifest, mutate((spine) => {
      spine.coordinates[0].source_refs = [{ path: 'context/jira.md', locator: 'AC-1' }]
      return spine
    })).join('\n')).toMatch(/coordinate schema/)
    expect(validateOutputSet(manifest, mutate((spine) => {
      spine.coordinates[0].source_refs = ['sources/context/jira.md']
      return spine
    })).join('\n')).toMatch(/coordinate schema/)
    expect(validateOutputSet(manifest, mutate((spine) => {
      spine.coordinates[0].source_refs = ['sources/../jira.md#AC-1']
      return spine
    })).join('\n')).toMatch(/coordinate schema/)
    expect(validateOutputSet(manifest, mutate((spine) => {
      spine.coordinates[0].source_refs = ['sources/<snapshot-relative-path>#<locator>']
      return spine
    })).join('\n')).toMatch(/coordinate schema/)
    expect(validateOutputSet(manifest, mutate((spine) => {
      spine.risks[0].priority = 'critical'
      return spine
    })).join('\n')).toMatch(/risk/)
    expect(validateOutputSet(manifest, mutate((spine) => {
      spine.risks[0].source_refs = ['sources/context/jira.md']
      return spine
    })).join('\n')).toMatch(/risk schema/)
    expect(validateOutputSet(manifest, mutate((spine) => ({ ...spine, risks: [] }))).join('\n')).toMatch(/risk/)
  })

  it('rejects non-canonical source references in ledger and audit roots', () => {
    const ledgerManifest = manifestFor('coverage_ledger')
    const ledger = outputsFrom(buildGenerationPrompt({ basePrompt: 'Build ledger.', manifest: ledgerManifest }), 'coverage_ledger')
    ledger['coverage_ledger.json'].coordinates[0].source_refs = ['sources/context/jira.md']
    expect(validateOutputSet(ledgerManifest, ledger).join('\n')).toMatch(/ledger rows/)

    const auditManifest = manifestFor('unified_audit')
    const audit = outputsFrom(buildGenerationPrompt({ basePrompt: 'Audit.', manifest: auditManifest }), 'unified_audit')
    audit['audit_package.json'].responsibilities.coverage.findings[0].source_refs = [{ path: 'context/jira.md' }]
    expect(validateOutputSet(auditManifest, audit).join('\n')).toMatch(/audit schema/)
  })

  it('rejects representative aliases for every other mandatory JSON root', () => {
    const cases = [
      ['coverage_ledger', 'coverage_ledger.json', 'coordinates', 'authoritative_coordinates'],
      ['coverage_ledger', 'coverage_ledger.json', 'risks', 'risk_catalog'],
      ['unified_audit', 'audit_package.json', 'responsibilities', 'audits'],
      ['unified_audit', 'checkpoint_review.json', 'evidence_completeness', 'evidence'],
      ['canonical_draft', 'draft_validation.json', 'violations', 'errors'],
      ['final_refactor', 'finding_resolutions.json', 'resolutions', 'finding_resolutions'],
      ['final_refactor', 'final_validation.json', 'violations', 'errors'],
    ]
    for (const [responsibility, name, field, alias] of cases) {
      const manifest = manifestFor(responsibility)
      const prompt = buildGenerationPrompt({ basePrompt: `Perform ${responsibility}.`, manifest })
      const outputs = outputsFrom(prompt, responsibility)
      outputs[name] = rename(outputs[name], field, alias)
      expect(validateOutputSet(manifest, outputs), `${responsibility}/${field} -> ${alias}`).not.toEqual([])
    }
  })

  it('keeps run identity and absolute paths outside complete profile prompt templates', () => {
    const prompts = Object.fromEntries(CALL_SEQUENCES['static-s4'].map((name) => [name, `Perform ${name}.`]))
    const templates = buildGenerationPromptTemplates(CALL_SEQUENCES['static-s4'], prompts)
    for (const template of Object.values(templates)) {
      expect(template).toContain('"profile_id":{{PROFILE_ID_JSON}}')
      expect(template).toContain('"responsibility":{{RESPONSIBILITY_JSON}}')
      expect(template).toContain('{{#EACH_INPUT}}\n- {{ABSOLUTE_INPUT_PATH}}{{#IF_FAMILY}} family:{{INPUT_FAMILY}}{{/IF_FAMILY}} sha256:{{INPUT_SHA256}}\n{{/EACH_INPUT}}')
      expect(template).toContain('{{#EACH_OUTPUT}}\n- {{ABSOLUTE_OUTPUT_PATH}}\n{{/EACH_OUTPUT}}')
      expect(template).toContain('BEGIN EXACT OUTPUT:')
      expect(template).not.toContain('/tmp/qpo-v6/trial-1')
      expect(template).not.toContain(identity.profile_sha256)
    }
  })

  it('preserves the required 42-source intake and synthesis isolation clauses', () => {
    const manifest = {
      ...manifestFor('coverage_spine'),
      input_paths: [
        { path: 'source_snapshot.json', sha256: 'b'.repeat(64) },
        { path: 'sources/context/jira.md', family: 'jira', sha256: 'c'.repeat(64) },
      ],
    }
    const prompt = buildGenerationPrompt({ basePrompt: 'Build coverage.', manifest })
    expect(prompt).toContain('All listed source artifacts are required intake')
    expect(prompt).toContain('Visually inspect every listed Figma PNG at its exact file path')
    expect(prompt).not.toMatch(/semantic-(?:evaluator|reference)|(?:^|\/)golden(?:\/|$)/i)
  })
})

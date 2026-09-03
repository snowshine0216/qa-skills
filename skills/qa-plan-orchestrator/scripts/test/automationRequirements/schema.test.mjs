import { describe, expect, it } from 'vitest'
import {
  AUTOMATION_REQUIREMENTS_FILENAME,
  AUTOMATION_REQUIREMENTS_VERSION,
  DISPOSITION_KEYS,
  DISPOSITION_KINDS,
  REQUIREMENT_KEYS,
  SOURCE_KEYS,
  STEP_KEYS,
  TARGET_KEYS,
  TOP_LEVEL_KEYS,
  exactKeyFailures,
  extraOrMissingKeys,
  planSha256,
} from '../../lib/automationRequirements/schema.mjs'

describe('automation requirements schema', () => {
  it('exports the v2 sidecar constants', () => {
    expect(AUTOMATION_REQUIREMENTS_VERSION).toBe('qa-automation-requirements/v2')
    expect(AUTOMATION_REQUIREMENTS_FILENAME).toBe('qa_automation_requirements.json')
    expect([...DISPOSITION_KINDS]).toEqual(['e2e_candidate', 'lower_level', 'manual', 'deferred'])
  })

  it('lists exact keys for the sidecar envelope and nested records', () => {
    expect([...TOP_LEVEL_KEYS]).toEqual([
      'version', 'feature_id', 'plan_sha256', 'clarification_sha256', 'requirements',
    ])
    expect([...REQUIREMENT_KEYS]).toEqual([
      'id', 'source', 'priority', 'targets', 'iterates', 'fixture_refs', 'steps', 'disposition',
    ])
    expect([...SOURCE_KEYS]).toEqual(['scenario_id', 'title', 'references'])
    expect([...TARGET_KEYS]).toEqual(['surface', 'mode'])
    expect([...STEP_KEYS]).toEqual(['action', 'expected', 'claim_keys'])
    expect([...DISPOSITION_KEYS]).toEqual(['kind', 'evidence'])
  })

  it('hashes the exact plan bytes without trimming', () => {
    expect(planSha256('abc')).toBe(planSha256('abc'))
    expect(planSha256('abc')).not.toBe(planSha256('abc\n'))
    expect(planSha256('abc')).toMatch(/^[0-9a-f]{64}$/)
  })

  it('reports extra and missing keys without mutating the input', () => {
    const value = { version: 'v1', extra: true }
    const { extra, missing } = extraOrMissingKeys(value, TOP_LEVEL_KEYS)
    expect(extra).toEqual(['extra'])
    expect(missing).toEqual(['feature_id', 'plan_sha256', 'clarification_sha256', 'requirements'])
    expect(value).toEqual({ version: 'v1', extra: true })
  })

  it('turns extra and missing keys into labeled failures', () => {
    const failures = exactKeyFailures({ id: 'req_1', extra: 1 }, REQUIREMENT_KEYS, 'requirements[0]')
    expect(failures.some((message) => message.includes('unknown key "extra"'))).toBe(true)
    expect(failures.some((message) => message.includes('missing key "source"'))).toBe(true)
  })
})

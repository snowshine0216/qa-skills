import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  APPLICABILITY_STATUSES,
  CAP_REASONS,
  COMPLETENESS_STATUSES,
  COVERAGE_STATUSES,
  DEFAULT_LIMITS,
  EVIDENCE_STATUSES,
  SCHEMA_VERSION,
  SEARCH_SCOPES,
  SOURCE_KINDS,
  SOURCE_POLICY_VERSION,
} from '../../lib/evidence/schema.mjs'

describe('evidence schema', () => {
  it('pins the lookup schema version', () => {
    expect(SCHEMA_VERSION).toBe('customer-defect-trends-evidence-lookup/v1')
  })

  it('freezes source, completeness, applicability, and search vocabularies', () => {
    expect(SOURCE_KINDS).toEqual([
      'portal',
      'planner',
      'confluence',
      'xmind',
      'execution',
      'jira-link',
    ])
    expect(COMPLETENESS_STATUSES).toEqual(['complete', 'truncated', 'unknown', 'unavailable'])
    expect(CAP_REASONS).toEqual([
      'client-row-cap',
      'permission',
      'conversion-failed',
      'retention-expired',
    ])
    expect(APPLICABILITY_STATUSES).toEqual(['applicable', 'not-applicable', 'unknown'])
    expect(COVERAGE_STATUSES).toEqual(['supported', 'partial', 'unknown', 'unavailable'])
    expect(EVIDENCE_STATUSES).toEqual([
      'supported',
      'partial',
      'unknown',
      'unavailable',
      'contradicted',
    ])
    expect(SEARCH_SCOPES).toEqual(['exact-key', 'predecessor', 'shared-suite', 'exhausted'])
    expect(Object.isFrozen(SOURCE_KINDS)).toBe(true)
    expect(Object.isFrozen(DEFAULT_LIMITS)).toBe(true)
  })

  it('does not default confluence discovery to the QPO 12-folder cap', () => {
    expect(DEFAULT_LIMITS.maxFolders).toBeGreaterThan(12)
  })

  it('loads a token-free evidence-source config', () => {
    const configPath = join(
      dirname(fileURLToPath(import.meta.url)),
      '../../../config/evidence-source.json',
    )
    const config = JSON.parse(readFileSync(configPath, 'utf8'))
    expect(config.sourcePolicyVersion).toBe(SOURCE_POLICY_VERSION)
    expect(config.portal.allowedOrigins).toContain('http://127.0.0.1:4173')
    expect(config.planner.skill).toBe('qa-plan-orchestrator')
    expect(config.confluence.historicalFolderWalk).toBe(true)
    expect(JSON.stringify(config)).not.toMatch(/token|secret|password|webhook/i)
  })
})

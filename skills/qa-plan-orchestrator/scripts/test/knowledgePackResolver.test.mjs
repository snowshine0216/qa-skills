import { describe, it, expect } from 'vitest'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { resolveKnowledgePackKey, isQaPlanTarget } from '../lib/knowledgePackResolver.mjs'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

const QA_PLAN_PATH = 'skills/qa-plan-orchestrator'

describe('isQaPlanTarget', () => {
  it('returns true when targetSkillPath includes qa-plan-orchestrator', () => {
    expect(isQaPlanTarget({ targetSkillPath: 'skills/qa-plan-orchestrator' })).toBe(true)
  })

  it('returns true when targetSkillName includes qa-plan', () => {
    expect(isQaPlanTarget({ targetSkillName: 'qa-plan-generator' })).toBe(true)
  })

  it('returns true when benchmarkProfile starts with qa-plan', () => {
    expect(isQaPlanTarget({ benchmarkProfile: 'qa-plan-v2' })).toBe(true)
  })

  it('returns false when none match', () => {
    expect(isQaPlanTarget({ targetSkillName: 'rca', targetSkillPath: 'skills/rca' })).toBe(false)
  })
})

describe('resolveKnowledgePackKey', () => {
  const baseArgs = { repoRoot: '/any', targetSkillPath: QA_PLAN_PATH }

  it('returns provided key when requestedKnowledgePackKey is set', () => {
    const result = resolveKnowledgePackKey({ ...baseArgs, requestedKnowledgePackKey: 'my-pack' })
    expect(result).toEqual({ key: 'my-pack', source: 'provided' })
  })

  it('returns not_applicable when not a qa-plan target', () => {
    const result = resolveKnowledgePackKey({
      repoRoot: '/any', targetSkillPath: 'skills/rca', targetSkillName: 'rca',
    })
    expect(result).toEqual({ key: null, source: 'not_applicable' })
  })

  it('returns feature_family when featureFamily is set', () => {
    const result = resolveKnowledgePackKey({
      ...baseArgs, targetSkillPath: QA_PLAN_PATH, featureFamily: 'report-editor',
    })
    expect(result).toEqual({ key: 'report-editor', source: 'feature_family' })
  })

  it('normalizes featureFamily to lowercase', () => {
    const result = resolveKnowledgePackKey({
      ...baseArgs, targetSkillPath: QA_PLAN_PATH, featureFamily: 'Report-Editor',
    })
    expect(result).toEqual({ key: 'report-editor', source: 'feature_family' })
  })

  it('resolves from cases.json when featureId matches', () => {
    const root = join(tmpdir(), `kp-test-${Date.now()}`)
    const casesDir = join(root, QA_PLAN_PATH, 'benchmarks', 'qa-plan-v2')
    mkdirSync(casesDir, { recursive: true })
    writeFileSync(
      join(casesDir, 'cases.json'),
      JSON.stringify({ cases: [{ feature_id: 'BCIN-9999', knowledge_pack_key: 'report-editor' }] }),
    )
    try {
      const result = resolveKnowledgePackKey({
        repoRoot: root, targetSkillPath: QA_PLAN_PATH, featureId: 'BCIN-9999',
      })
      expect(result).toEqual({ key: 'report-editor', source: 'cases_lookup' })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('falls back to default_general when featureId has no cases.json match', () => {
    const root = join(tmpdir(), `kp-test-${Date.now()}`)
    const casesDir = join(root, QA_PLAN_PATH, 'benchmarks', 'qa-plan-v2')
    mkdirSync(casesDir, { recursive: true })
    writeFileSync(join(casesDir, 'cases.json'), JSON.stringify({ cases: [] }))
    try {
      const result = resolveKnowledgePackKey({
        repoRoot: root, targetSkillPath: QA_PLAN_PATH, featureId: 'BCIN-0000',
      })
      expect(result).toEqual({ key: 'general', source: 'default_general' })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('falls back to default_general when cases.json is missing', () => {
    const root = join(tmpdir(), `kp-test-${Date.now()}`)
    mkdirSync(root, { recursive: true })
    try {
      const result = resolveKnowledgePackKey({
        repoRoot: root, targetSkillPath: QA_PLAN_PATH, featureId: 'BCIN-1234',
      })
      expect(result).toEqual({ key: 'general', source: 'default_general' })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('returns cases_lookup using the repo actual cases.json for BCIN-7289', () => {
    const result = resolveKnowledgePackKey({
      repoRoot: REPO_ROOT,
      targetSkillPath: QA_PLAN_PATH,
      featureId: 'BCIN-7289',
    })
    expect(result).toEqual({ key: 'report-editor', source: 'cases_lookup' })
  })
})

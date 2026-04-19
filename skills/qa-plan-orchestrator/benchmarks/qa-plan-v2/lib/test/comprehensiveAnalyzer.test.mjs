import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { rm } from 'node:fs/promises'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateFailureAnalysis, classifyFailureType, analyzeValidatorPatterns } from '../comprehensiveAnalyzer.mjs'

describe('comprehensiveAnalyzer', () => {
  it('should classify failure types correctly', () => {
    expect(classifyFailureType([
      { name: 'xmind_hierarchy', ok: false, message: 'Missing # heading' }
    ])).toBe('structural')

    expect(classifyFailureType([
      { name: 'executable_steps', ok: false, message: 'No actionable steps found' }
    ])).toBe('content')

    expect(classifyFailureType([
      { name: 'final_layering', ok: false, message: 'Invalid JSON format' }
    ])).toBe('format')
  })

  it('should analyze validator patterns across rounds', () => {
    const rounds = [
      { round: 1, ok: false, validators: [
        { name: 'xmind_hierarchy', ok: false, message: 'Missing heading' },
        { name: 'executable_steps', ok: true, message: null }
      ]},
      { round: 2, ok: false, validators: [
        { name: 'xmind_hierarchy', ok: false, message: 'Still missing heading' },
        { name: 'executable_steps', ok: false, message: 'Steps unclear' }
      ]}
    ]

    const patterns = analyzeValidatorPatterns(rounds)

    expect(patterns.persistent).toContain('xmind_hierarchy')
    expect(patterns.emerging).toContain('executable_steps')
    expect(patterns.summary).toContain('xmind_hierarchy failed in all 2 rounds')
    expect(patterns.summary).toContain('executable_steps failed in 1 of 2 rounds')
  })

  it('should generate comprehensive failure analysis report', async () => {
    const rounds = [
      { round: 1, ok: false, validators: [
        { name: 'xmind_hierarchy', ok: false, message: 'Missing heading' }
      ]},
      { round: 2, ok: false, validators: [
        { name: 'xmind_hierarchy', ok: false, message: 'Still missing' }
      ]}
    ]

    const report = await generateFailureAnalysis({
      phaseId: 'phase4a',
      featureId: 'TEST-123',
      rounds,
      sessionActions: []
    })

    expect(report).toContain('TEST-123')
    expect(report).toContain('phase4a')
    expect(report).toContain('structural')
    expect(report).toContain('xmind_hierarchy')
  })
})

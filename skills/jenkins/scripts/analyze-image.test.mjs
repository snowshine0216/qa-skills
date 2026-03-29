import { describe, it, expect } from 'vitest'
import { buildVisionPrompt, parseClassification, analyzeImagePair } from './analyze-image.mjs'

describe('buildVisionPrompt', () => {
  it('includes test context in the prompt', () => {
    const prompt = buildVisionPrompt({ testName: 'testLogin', suiteName: 'LoginSuite' })
    expect(prompt).toContain('testLogin')
    expect(prompt).toContain('LoginSuite')
  })

  it('includes baseline and actual labels', () => {
    const prompt = buildVisionPrompt()
    expect(prompt).toContain('BASELINE')
    expect(prompt).toContain('ACTUAL')
  })
})

describe('parseClassification', () => {
  it('parses valid JSON response', () => {
    const response = '{"classification": "real_regression", "confidence": 0.95, "reasoning": "Button moved", "diffDetails": "shifted 20px"}'
    const result = parseClassification(response, { testName: 'testLogin', suiteName: 'LoginSuite' })
    expect(result.classification).toBe('real_regression')
    expect(result.confidence).toBe(0.95)
    expect(result.reasoning).toBe('Button moved')
    expect(result.diffDetails).toBe('shifted 20px')
    expect(result.testName).toBe('testLogin')
  })

  it('defaults to needs_human_review on unparseable response', () => {
    const result = parseClassification('not json at all')
    expect(result.classification).toBe('needs_human_review')
    expect(result.confidence).toBe(0.0)
    expect(result.reasoning).toBe('Failed to parse LLM response')
  })

  it('defaults to needs_human_review when confidence is missing', () => {
    const response = '{"classification": "real_regression", "reasoning": "something"}'
    const result = parseClassification(response)
    expect(result.confidence).toBe(0.5)
  })
})

describe('analyzeImagePair', () => {
  it('throws when baseline file does not exist', async () => {
    const callVisionFn = async () => '{}'
    await expect(
      analyzeImagePair('/nonexistent/baseline.png', '/nonexistent/actual.png', {}, callVisionFn)
    ).rejects.toThrow('Baseline image not found')
  })

  it('calls vision function and returns parsed classification', async () => {
    const { writeFileSync, mkdirSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')

    const dir = join(tmpdir(), `analyze-image-test-${Date.now()}`)
    mkdirSync(dir, { recursive: true })
    const baselinePath = join(dir, 'baseline.png')
    const actualPath = join(dir, 'actual.png')
    writeFileSync(baselinePath, Buffer.from('fake-baseline'))
    writeFileSync(actualPath, Buffer.from('fake-actual'))

    const mockVision = async () => '{"classification": "false_alarm", "confidence": 0.9, "reasoning": "No diff", "diffDetails": ""}'
    const result = await analyzeImagePair(baselinePath, actualPath, { testName: 'test1', suiteName: 'suite1' }, mockVision)

    expect(result.classification).toBe('false_alarm')
    expect(result.confidence).toBe(0.9)
    expect(result.testName).toBe('test1')

    const { rmSync } = await import('node:fs')
    rmSync(dir, { recursive: true })
  })
})

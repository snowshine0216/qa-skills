import { describe, it, expect } from 'vitest'
import { buildVisionPrompt, parseClassification, buildImagePairRequest } from './analyze-image.mjs'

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

describe('buildImagePairRequest', () => {
  it('returns an openclaw manifest entry with agentName: image-comparison-reviewer', () => {
    const req = buildImagePairRequest('/baseline.png', '/actual.png', { testName: 'myTest' }, '/out/result.json')
    expect(req.openclaw.agentName).toBe('image-comparison-reviewer')
  })

  it('includes both image paths in the task text', () => {
    const req = buildImagePairRequest('/path/to/baseline.png', '/path/to/actual.png', {}, '/out.json')
    expect(req.openclaw.args.task).toContain('/path/to/baseline.png')
    expect(req.openclaw.args.task).toContain('/path/to/actual.png')
  })

  it('uses context.testName as label, falls back to image-pair', () => {
    const withName = buildImagePairRequest('/b.png', '/a.png', { testName: 'loginTest' }, '/out.json')
    expect(withName.openclaw.args.label).toBe('loginTest')

    const withoutName = buildImagePairRequest('/b.png', '/a.png', {}, '/out.json')
    expect(withoutName.openclaw.args.label).toBe('image-pair')
  })

  it('sets output_file in args', () => {
    const req = buildImagePairRequest('/b.png', '/a.png', {}, '/output/verdict.json')
    expect(req.openclaw.args.output_file).toBe('/output/verdict.json')
  })
})

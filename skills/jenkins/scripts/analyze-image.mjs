import { buildDispatchRequest } from '../../../lib/dispatchEnvelope.mjs'

// Pure: build the vision prompt for comparing two screenshots
export function buildVisionPrompt(context = {}) {
  return `You are a QA image comparison analyst. Compare these two screenshots:
- Image 1: BASELINE (expected appearance)
- Image 2: ACTUAL (current appearance)

Test context: ${context.testName ?? 'unknown'} in ${context.suiteName ?? 'unknown'}

Classify the difference as one of:
- real_regression: Genuine UI change that needs fixing (layout shift, missing element, color change, wrong content)
- environment_flake: Difference caused by environment (font rendering, anti-aliasing, screen resolution)
- false_alarm: No meaningful visual difference, comparison tool false positive
- needs_human_review: Uncertain, requires human judgment

Respond with ONLY valid JSON:
{"classification": "...", "confidence": 0.0-1.0, "reasoning": "one line explanation", "diffDetails": "specific visual differences noted"}`
}

// Pure: parse LLM response into structured classification
export function parseClassification(response, context = {}) {
  try {
    const jsonMatch = response.match(/\{[\s\S]*\}/)
    if (!jsonMatch) throw new Error('No JSON found')
    const parsed = JSON.parse(jsonMatch[0])
    const valid = ['real_regression', 'environment_flake', 'false_alarm', 'needs_human_review']
    return {
      classification: valid.includes(parsed.classification) ? parsed.classification : 'needs_human_review',
      confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.5,
      reasoning: parsed.reasoning ?? 'No reasoning provided',
      diffDetails: parsed.diffDetails ?? '',
      testName: context.testName ?? 'unknown',
      suiteName: context.suiteName ?? 'unknown',
    }
  } catch {
    return {
      classification: 'needs_human_review',
      confidence: 0.0,
      reasoning: 'Failed to parse LLM response',
      diffDetails: '',
      testName: context.testName ?? 'unknown',
      suiteName: context.suiteName ?? 'unknown',
    }
  }
}

// Pure: build dispatch manifest request for an image pair
export function buildImagePairRequest(baselinePath, actualPath, context, outputFile) {
  const prompt = buildVisionPrompt(context)
  const task = `${prompt}\n\nBaseline image path: ${baselinePath}\nActual image path: ${actualPath}`
  return buildDispatchRequest({
    agentName: 'image-comparison-reviewer',
    args: {
      label: context.testName ?? 'image-pair',
      task,
      output_file: outputFile,
      output_format: 'json',
    },
  })
}

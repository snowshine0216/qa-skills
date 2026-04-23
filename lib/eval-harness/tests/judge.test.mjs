import { describe, it, expect } from 'vitest'
import { runJudges, parseJudgeResponse, weightedOverall, buildJudgePrompt } from '../judge.mjs'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function tmpDir() {
  return mkdtempSync(join(tmpdir(), 'judge-'))
}

describe('parseJudgeResponse', () => {
  it('parses a well-formed JSON block with score + rationale', () => {
    const r = parseJudgeResponse('{"score": 0.8, "rationale": "clear"}')
    expect(r.score).toBe(0.8)
    expect(r.rationale).toBe('clear')
  })

  it('parses a fenced JSON block inside prose', () => {
    const raw = 'Some preamble\n```json\n{"score": 0.5, "rationale": "mid"}\n```\ntrailing'
    const r = parseJudgeResponse(raw)
    expect(r.score).toBe(0.5)
  })

  it('clamps score to [0,1]', () => {
    expect(parseJudgeResponse('{"score": 1.5, "rationale": ""}').score).toBe(1)
    expect(parseJudgeResponse('{"score": -0.2, "rationale": ""}').score).toBe(0)
  })

  it('recognizes the escape hatch "unknown"', () => {
    const r = parseJudgeResponse('{"score": "unknown", "rationale": "insufficient artifact"}')
    expect(r.score).toBe('unknown')
  })

  it('returns { score: null } on unparseable input', () => {
    expect(parseJudgeResponse('garbage').score).toBe(null)
    expect(parseJudgeResponse('').score).toBe(null)
  })

  it('accepts integer scores between 0 and 5 (will rescale) when normalize=true', () => {
    const r = parseJudgeResponse('{"score": 4, "rationale": ""}', { normalize5: true })
    expect(r.score).toBe(0.8) // 4/5
  })
})

describe('weightedOverall', () => {
  it('computes weighted mean of numeric scores, ignoring "unknown"', () => {
    const scores = [
      { dimension: 'a', score: 1.0, weight: 0.5 },
      { dimension: 'b', score: 0.5, weight: 0.5 },
    ]
    expect(weightedOverall(scores)).toBe(0.75)
  })

  it('returns null when every score is unknown', () => {
    const scores = [
      { dimension: 'a', score: 'unknown', weight: 0.5 },
      { dimension: 'b', score: 'unknown', weight: 0.5 },
    ]
    expect(weightedOverall(scores)).toBe(null)
  })

  it('reweights remaining dimensions when some are unknown', () => {
    const scores = [
      { dimension: 'a', score: 1.0, weight: 0.25 },
      { dimension: 'b', score: 0.4, weight: 0.25 },
      { dimension: 'c', score: 'unknown', weight: 0.5 },
    ]
    // Only a + b count; 1.0*0.25 + 0.4*0.25 = 0.35; sum_weight = 0.5; 0.35/0.5 = 0.7
    expect(weightedOverall(scores)).toBeCloseTo(0.7, 3)
  })
})

describe('buildJudgePrompt', () => {
  it('renders rubric template with {{artifact_content}} substitution', async () => {
    const dir = tmpDir()
    writeFileSync(join(dir, 'rubric.md'), 'Rate concreteness 0-1.\nARTIFACT:\n{{artifact_content}}\nReturn JSON.')
    mkdirSync(join(dir, 'context'), { recursive: true })
    writeFileSync(join(dir, 'context', 'draft.md'), 'body123')
    const prompt = await buildJudgePrompt({
      rubricPath: join(dir, 'rubric.md'),
      runDir: dir,
      artifactPaths: ['context/draft.md'],
    })
    expect(prompt).toContain('body123')
    expect(prompt).not.toContain('{{artifact_content}}')
    expect(prompt).toContain('Rate concreteness')
  })

  it('joins multiple artifacts with a clear separator', async () => {
    const dir = tmpDir()
    writeFileSync(join(dir, 'rubric.md'), 'A:\n{{artifact_content}}')
    writeFileSync(join(dir, 'a.md'), 'alpha')
    writeFileSync(join(dir, 'b.md'), 'beta')
    const prompt = await buildJudgePrompt({
      rubricPath: join(dir, 'rubric.md'),
      runDir: dir,
      artifactPaths: ['a.md', 'b.md'],
    })
    expect(prompt).toContain('alpha')
    expect(prompt).toContain('beta')
    expect(prompt).toMatch(/a\.md[\s\S]+b\.md/) // a file name appears before b
  })
})

describe('runJudges — stub mode', () => {
  it('returns scores:null for every dimension with mode=stub', async () => {
    const dir = tmpDir()
    writeFileSync(join(dir, 'rubric.md'), 'Rate it. {{artifact_content}}')
    writeFileSync(join(dir, 'artifact.md'), 'content')
    const result = await runJudges({
      stageId: 'phase_4a',
      runDir: dir,
      rubrics: [
        { dimension: 'a', rubricPath: join(dir, 'rubric.md'), weight: 1.0 },
      ],
      artifactPaths: ['artifact.md'],
      mode: 'stub',
    })
    expect(result.scores).toEqual({ a: null })
    expect(result.overall).toBe(null)
    expect(result.mode).toBe('stub')
  })
})

describe('runJudges — dispatch mode', () => {
  it('dispatches one call per dimension and aggregates', async () => {
    const dir = tmpDir()
    writeFileSync(join(dir, 'rubric_a.md'), 'A {{artifact_content}}')
    writeFileSync(join(dir, 'rubric_b.md'), 'B {{artifact_content}}')
    writeFileSync(join(dir, 'artifact.md'), 'body')

    const dispatched = []
    const fakeDispatch = async ({ dimension }) => {
      dispatched.push(dimension)
      return { score: dimension === 'a' ? 0.8 : 0.4, rationale: `r_${dimension}` }
    }

    const result = await runJudges({
      stageId: 'phase_4a',
      runDir: dir,
      rubrics: [
        { dimension: 'a', rubricPath: join(dir, 'rubric_a.md'), weight: 0.5 },
        { dimension: 'b', rubricPath: join(dir, 'rubric_b.md'), weight: 0.5 },
      ],
      artifactPaths: ['artifact.md'],
      mode: 'dispatch',
      dispatch: fakeDispatch,
    })

    expect(dispatched.sort()).toEqual(['a', 'b'])
    expect(result.scores.a).toBe(0.8)
    expect(result.scores.b).toBe(0.4)
    expect(result.overall).toBeCloseTo(0.6, 3)
  })

  it('honors the "unknown" escape hatch and rescales remaining weights', async () => {
    const dir = tmpDir()
    writeFileSync(join(dir, 'r.md'), '{{artifact_content}}')
    writeFileSync(join(dir, 'art.md'), 'x')
    const dispatch = async ({ dimension }) => ({
      score: dimension === 'unk' ? 'unknown' : 0.6,
      rationale: '',
    })
    const result = await runJudges({
      stageId: 's', runDir: dir,
      rubrics: [
        { dimension: 'a', rubricPath: join(dir, 'r.md'), weight: 0.5 },
        { dimension: 'unk', rubricPath: join(dir, 'r.md'), weight: 0.5 },
      ],
      artifactPaths: ['art.md'],
      mode: 'dispatch',
      dispatch,
    })
    expect(result.scores.unk).toBe('unknown')
    expect(result.overall).toBe(0.6) // only 'a' counted
  })

  it('runs dimensions concurrently (Promise.all semantics)', async () => {
    const dir = tmpDir()
    writeFileSync(join(dir, 'r.md'), '{{artifact_content}}')
    writeFileSync(join(dir, 'art.md'), 'x')
    let maxConcurrent = 0
    let live = 0
    const dispatch = async () => {
      live += 1
      maxConcurrent = Math.max(maxConcurrent, live)
      // Keep the overlap window wide enough that loaded CI hosts still observe concurrency.
      await new Promise((res) => setTimeout(res, 100))
      live -= 1
      return { score: 0.5, rationale: '' }
    }
    await runJudges({
      stageId: 's', runDir: dir,
      rubrics: [
        { dimension: 'a', rubricPath: join(dir, 'r.md'), weight: 0.33 },
        { dimension: 'b', rubricPath: join(dir, 'r.md'), weight: 0.33 },
        { dimension: 'c', rubricPath: join(dir, 'r.md'), weight: 0.34 },
      ],
      artifactPaths: ['art.md'],
      mode: 'dispatch',
      dispatch,
    })
    expect(maxConcurrent).toBe(3)
  })

  it('returns structured error (overall: null) when dispatch is missing instead of throwing', async () => {
    const dir = tmpDir()
    writeFileSync(join(dir, 'r.md'), '{{artifact_content}}')
    const result = await runJudges({
      stageId: 's', runDir: dir,
      rubrics: [{ dimension: 'a', rubricPath: join(dir, 'r.md'), weight: 1 }],
      mode: 'dispatch',
      // dispatch intentionally omitted
    })
    expect(result.overall).toBe(null)
    expect(result.scores.a).toBe(null)
    expect(result.details[0].error).toMatch(/dispatch/)
  })

  it('records failing dispatch as score: null + error', async () => {
    const dir = tmpDir()
    writeFileSync(join(dir, 'r.md'), '{{artifact_content}}')
    writeFileSync(join(dir, 'art.md'), 'x')
    const dispatch = async () => { throw new Error('model overloaded') }
    const result = await runJudges({
      stageId: 's', runDir: dir,
      rubrics: [{ dimension: 'a', rubricPath: join(dir, 'r.md'), weight: 1 }],
      artifactPaths: ['art.md'],
      mode: 'dispatch', dispatch,
    })
    expect(result.scores.a).toBe(null)
    expect(result.details[0].error).toMatch(/overloaded/)
  })
})

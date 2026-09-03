import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'
import { proposal } from '../clarification/fixtures.mjs'
import { classifyEvidenceTimestamp } from '../../../benchmarks/requirements-clarification/lib/recallCutoff.mjs'
import { holdoutRefusalReasons, scanSealedKeys } from '../../../benchmarks/requirements-clarification/lib/recallContamination.mjs'
import { itemCoversLabel } from '../../../benchmarks/requirements-clarification/lib/recallMatch.mjs'
import {
  aggregateHoldout,
  median,
  scoreTrial,
  trainingGate,
} from '../../../benchmarks/requirements-clarification/lib/recallScore.mjs'
import { validateRecallCampaign } from '../../../benchmarks/requirements-clarification/lib/recallCampaign.mjs'
import { plannerInputDir } from '../../../benchmarks/requirements-clarification/lib/recallInputs.mjs'
import { scanForSecrets } from '../../../benchmarks/defect-recall/sanitizeFixture.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const INPUTS_SOURCE = join(
  TEST_DIR,
  '../../../benchmarks/requirements-clarification/lib/recallInputs.mjs',
)

const CUTOFF = '2026-08-27T10:10:10.253Z'
const BLOCKER = {
  id: 'syn-transition',
  implicated_property: 'expected_transition',
  affected_property: 'clock label',
  kind: 'requirement_gap',
  blocking: true,
  concepts: [['clock label'], ['appear', 'remain-visible']],
  miss_shape: null,
}

function askedFrom(proposals) {
  return buildClarificationPacket({
    featureId: 'SYN-TRAIN',
    askedAt: '2026-09-03T00:00:00Z',
    proposals,
  }).packet.items
}

describe('recallCutoff', () => {
  it('classifies the millisecond before cutoff as pre_cutoff', () => {
    expect(classifyEvidenceTimestamp('2026-08-27T10:10:10.252Z', CUTOFF)).toBe('pre_cutoff')
    expect(classifyEvidenceTimestamp(CUTOFF, CUTOFF)).toBe('post_cutoff')
    expect(classifyEvidenceTimestamp('2026-08-27T10:10:10.254Z', CUTOFF)).toBe('post_cutoff')
  })
})

describe('recallMatch', () => {
  const item = {
    implicated_property: 'expected_transition',
    affected_property: 'clock label',
    claim_statement: 'The clock label should appear.',
    question_text: 'What transition?',
    evidence_refs: [{ quote: 'Clock label appears' }],
  }

  it('requires every concept group and any alias within a group', () => {
    expect(itemCoversLabel(item, BLOCKER)).toBe(true)
    expect(itemCoversLabel(item, { ...BLOCKER, concepts: [['clock label'], ['hide']] })).toBe(false)
    expect(itemCoversLabel(item, { ...BLOCKER, implicated_property: 'applicability' })).toBe(false)
  })
})

describe('recallScore', () => {
  const asked = askedFrom([proposal({ proposed_closing_values: [] })])

  it('scores recall and the 0.85 precision boundary', () => {
    const hit = scoreTrial({ askedItems: asked, blockerLabels: [BLOCKER], clearControls: [] })
    expect(hit.recall).toBe(1)
    expect(trainingGate(hit).recallOk).toBe(true)
    expect(trainingGate({ recall: 1, precision: 0.85 }).precisionOk).toBe(true)
    expect(trainingGate({ recall: 1, precision: 0.849 }).precisionOk).toBe(false)
  })

  it('drops exploratory_unknown so it is not a false positive', () => {
    const items = askedFrom([
      proposal({ proposed_closing_values: [] }),
      proposal({
        kind: 'exploratory_unknown',
        implicated_property: 'permissions',
        claim_statement: 'What about iOS?',
        question_text: 'iOS?',
        proposed_closing_values: [],
      }),
    ])
    const scored = scoreTrial({ askedItems: items, blockerLabels: [BLOCKER], clearControls: [] })
    expect(scored.falsePositives).toBe(0)
    expect(scored.precision).toBe(1)
  })

  it('excludes canary asked items from training denominators', () => {
    const training = scoreTrial({ askedItems: asked, blockerLabels: [BLOCKER], clearControls: [] })
    const canary = scoreTrial({
      askedItems: askedFrom([proposal({
        claim_statement: 'Canary only question about filters.',
        question_text: 'Filters?',
        implicated_property: 'precondition',
        affected_property: 'filters',
        proposed_closing_values: [],
      })]),
      blockerLabels: [],
      clearControls: [],
      scored: false,
    })
    expect(canary.scored).toBe(false)
    expect(training.recall).toBe(1)
    expect(training.askedCount).toBe(asked.length)
  })

  it('uses MIN for miss-shape coverage and MEDIAN for overall holdout recall', () => {
    expect(median([0.5, 1, 0.7])).toBe(0.7)
    const trials = [
      { recall: 0.5, precision: 0.8, missShapeRecall: 1 },
      { recall: 1, precision: 0.9, missShapeRecall: 1 },
      { recall: 0.7, precision: 0.7, missShapeRecall: 2 / 3 },
    ]
    const agg = aggregateHoldout(trials)
    expect(agg.recall).toBe(0.7)
    expect(agg.precision).toBe(0.8)
    expect(agg.missShapeRecall).toBeCloseTo(2 / 3)
  })

  it('fails the training gate when trials are missing', () => {
    expect(trainingGate({ recall: null, precision: null, missingTrials: true }).recallOk).toBe(false)
  })
})

describe('contamination and campaign validation', () => {
  it('finds sealed tokens case-insensitively', () => {
    const findings = scanSealedKeys(
      [{ path: 'inputs/jira.md', text: 'see LAST UPDATED footer' }],
      ['Last Updated'],
      'inputs',
    )
    expect(findings).toEqual([{ path: 'inputs/jira.md', key: 'Last Updated', kind: 'inputs' }])
  })

  it('refuses holdout scoring when contaminated', () => {
    expect(holdoutRefusalReasons({ contaminationCount: 1 })).toEqual(['holdout_contamination'])
    expect(holdoutRefusalReasons({ contaminationCount: 0 })).toEqual([])
  })

  it('planner-input module source does not name sealed classification', () => {
    const source = readFileSync(INPUTS_SOURCE, 'utf8')
    expect(source).not.toContain('classification.json')
    expect(source).not.toContain('sealed/classification')
    expect(plannerInputDir('/camp', 'SYN-HOLD')).toBe(join('/camp', 'frozen-inputs', 'SYN-HOLD', 'inputs'))
  })

  it('rejects missing miss shapes, canary blockers, and empty training', () => {
    const campaign = {
      cases: [
        { key: 'SYN-TRAIN', role: 'training' },
        { key: 'SYN-HOLD', role: 'sealed_holdout' },
        { key: 'SYN-CANARY', role: 'canary' },
        { key: 'A', role: 'training' },
        { key: 'B', role: 'training' },
      ],
    }
    const errors = validateRecallCampaign(
      campaign,
      { features: [{ key: 'SYN-TRAIN', blockers: [] }, { key: 'SYN-CANARY', blockers: [BLOCKER] }] },
      { miss_shapes: [] },
    )
    expect(errors.join(' ')).toMatch(/blocker/i)
    expect(errors.join(' ')).toMatch(/canary/i)
    expect(errors.join(' ')).toMatch(/miss_shape|miss shape/i)
  })

  it('sanitizer reports zero secrets on neutralized text', () => {
    expect(scanForSecrets('host <HOST_1> token <TOKEN_1>')).toEqual([])
  })
})

describe.skipIf(process.env.CLARIFICATION_RECALL_CORPUS_GATE !== '1')('corpus gate', () => {
  it('meets the Q4 recall bars', async () => {
    const { evaluateRecallCampaign } = await import(
      '../../../benchmarks/requirements-clarification/lib/recallEvaluate.mjs'
    )
    const { dirname: dirName, join: joinPath } = await import('node:path')
    const { fileURLToPath: urlPath } = await import('node:url')
    const campaignRoot = joinPath(
      dirName(urlPath(import.meta.url)),
      '../../../benchmarks/requirements-clarification/campaigns/recall-v1',
    )
    const result = await evaluateRecallCampaign(campaignRoot, { buildClarificationPacket })
    expect(result.contaminationCount).toBe(0)
    expect(result.canary.scored).toBe(false)
    for (const key of ['BCED-5432', 'BCVE-6124', 'BCED-5250']) {
      expect(result.training[key].recall, key).toBe(1)
      expect(result.training[key].precision, key).toBeGreaterThanOrEqual(0.85)
    }
    expect(result.holdout.missShapeRecall).toBe(1)
    expect(result.holdout.recall).toBeGreaterThanOrEqual(0.7)
    expect(result.holdout.precision).toBeGreaterThanOrEqual(0.7)
  })
})

import { describe, expect, it } from 'vitest'
import { evaluateKnowledgeReadiness } from '../lib/knowledge-readiness.mjs'
import { buildClosedDefectRecord, validateClosedDefectRecord } from '../lib/closed-record.mjs'
import {
  INCOMPLETE_REASONS, INPUT, REJECTED_REASONS, acceptedOwnerFeedback, automationObservation,
  baseRecord, closedSnapshot, emptyBuiltInput, humanRootCause, observation,
} from './knowledge/readinessFixtures.mjs'

const ready = { status: 'ready', reasons: [] }
const incomplete = (...reasons) => ({ status: 'incomplete', reasons })
const rejected = (...reasons) => ({ status: 'rejected', reasons })

describe('evaluateKnowledgeReadiness admission table', () => {
  it('uses the exact incomplete and rejected reason vocabularies', () => {
    expect(INCOMPLETE_REASONS).toEqual([
      'missing-reusable-lesson',
      'missing-evidence-provenance',
      'automation-only-unverified',
      'unresolved-contradiction',
      'missing-environment-context',
    ])
    expect(REJECTED_REASONS).toEqual([
      'secret-scan-failed',
      'invalid-evidence-ref',
      'schema-invalid',
    ])
  })

  it('marks a human-supported root cause ready', () => {
    expect(evaluateKnowledgeReadiness(humanRootCause())).toEqual(ready)
  })

  it('marks a root cause backed by changelog or resolution provenance ready', () => {
    expect(evaluateKnowledgeReadiness(baseRecord({
      lessons: {
        rootCause: [{
          evidenceId: 'changelog-1',
          excerpt: 'Resolution records a null-check fix.',
          authorKind: 'automation',
          sourceKind: 'jira_changelog',
        }],
      },
      provenance: [{
        evidenceId: 'changelog-1',
        sourceKind: 'jira_changelog',
        createdAt: '2026-08-03T07:30:00.000Z',
        authorKind: 'automation',
        environment: null,
      }],
    }))).toEqual(ready)
  })

  it('marks a root cause with two independent sources ready', () => {
    expect(evaluateKnowledgeReadiness(baseRecord({
      lessons: {
        rootCause: [
          { evidenceId: 'comment-1', excerpt: 'Automation named the null path.', authorKind: 'automation' },
          { evidenceId: 'desc-1', excerpt: 'Description names the same path.', authorKind: 'automation' },
        ],
      },
      provenance: [
        { evidenceId: 'comment-1', sourceKind: 'jira_comment', createdAt: '2026-08-02T12:00:00.000Z', authorKind: 'automation' },
        { evidenceId: 'desc-1', sourceKind: 'jira_description', createdAt: '2026-08-01T09:00:00.000Z', authorKind: 'automation' },
      ],
    }))).toEqual(ready)
  })

  it('marks a human-supported workaround or fix ready', () => {
    expect(evaluateKnowledgeReadiness(baseRecord({
      lessons: {
        workaround: [{
          evidenceId: 'comment-2',
          excerpt: 'Clear the saved filter before export.',
          authorKind: 'human',
          sourceKind: 'jira_comment',
        }],
      },
      provenance: [{
        evidenceId: 'comment-2',
        sourceKind: 'jira_comment',
        createdAt: '2026-08-02T13:00:00.000Z',
        authorKind: 'human',
        environment: 'customer',
      }],
    }))).toEqual(ready)
  })

  it('marks a fix with a linked fix reference ready', () => {
    expect(evaluateKnowledgeReadiness(baseRecord({
      lessons: {
        fix: [{
          evidenceId: 'pr-1',
          excerpt: 'Guard the saved-filter path.',
          authorKind: 'automation',
          sourceKind: 'jira_comment',
          fixReference: 'PR-4421',
        }],
      },
      provenance: [{
        evidenceId: 'pr-1',
        sourceKind: 'jira_comment',
        createdAt: '2026-08-03T06:00:00.000Z',
        authorKind: 'automation',
        environment: 'customer',
      }],
    }))).toEqual(ready)
  })

  it('marks a confirmed reproduction lesson with environment ready', () => {
    expect(evaluateKnowledgeReadiness(baseRecord({
      triage: { reproductionState: 'confirmed', informationState: 'ready' },
      provenance: [{
        evidenceId: 'repro-1',
        sourceKind: 'jira_comment',
        createdAt: '2026-08-02T11:00:00.000Z',
        authorKind: 'human',
        environment: 'MCG',
      }],
    }))).toEqual(ready)
  })

  it('marks an accepted ownership fact ready', () => {
    expect(evaluateKnowledgeReadiness(baseRecord({
      lessons: {
        acceptedOwnershipFacts: [{
          accountId: 'accepted-owner',
          evidenceId: 'review-1',
          acceptedAt: '2026-08-03T07:00:00.000Z',
        }],
      },
    }))).toEqual(ready)
  })

  it('reports missing-reusable-lesson when no qualifying class exists', () => {
    expect(evaluateKnowledgeReadiness(baseRecord())).toEqual(incomplete('missing-reusable-lesson'))
  })

  it('reports missing-evidence-provenance when a lesson has no provenance', () => {
    expect(evaluateKnowledgeReadiness(baseRecord({
      lessons: {
        rootCause: [{
          evidenceId: 'comment-1',
          excerpt: 'Null dereference after the saved filter is applied.',
          authorKind: 'human',
        }],
      },
    }))).toEqual(incomplete('missing-evidence-provenance'))
  })

  it('reports automation-only-unverified for a single automation source', () => {
    expect(evaluateKnowledgeReadiness(baseRecord({
      lessons: {
        rootCause: [{
          evidenceId: 'bot-1',
          excerpt: 'Automation named a possible null path.',
          authorKind: 'automation',
        }],
      },
      provenance: [{
        evidenceId: 'bot-1',
        sourceKind: 'jira_comment',
        createdAt: '2026-08-02T12:00:00.000Z',
        authorKind: 'automation',
      }],
    }))).toEqual(incomplete('automation-only-unverified'))
  })

  it('reports unresolved-contradiction when triage is conflicting', () => {
    expect(evaluateKnowledgeReadiness({
      ...humanRootCause(),
      triage: { reproductionState: 'conflicting', informationState: 'ready' },
    })).toEqual(incomplete('unresolved-contradiction'))
  })

  it('reports missing-environment-context for confirmed reproduction without environment', () => {
    expect(evaluateKnowledgeReadiness(baseRecord({
      triage: { reproductionState: 'confirmed', informationState: 'ready' },
      provenance: [{
        evidenceId: 'repro-1',
        sourceKind: 'jira_comment',
        createdAt: '2026-08-02T11:00:00.000Z',
        authorKind: 'human',
        environment: null,
      }],
    }))).toEqual(incomplete('missing-environment-context'))
  })

  it('rejects secret-bearing excerpts', () => {
    expect(evaluateKnowledgeReadiness(baseRecord({
      lessons: {
        rootCause: [{
          evidenceId: 'comment-1',
          excerpt: 'password: CustomerPass123',
          authorKind: 'human',
        }],
      },
      provenance: [{
        evidenceId: 'comment-1',
        sourceKind: 'jira_comment',
        createdAt: '2026-08-02T12:00:00.000Z',
        authorKind: 'human',
      }],
    }))).toEqual(rejected('secret-scan-failed'))
  })

  it('rejects an invalid evidence reference', () => {
    expect(evaluateKnowledgeReadiness(baseRecord({
      lessons: {
        rootCause: [{
          evidenceId: '',
          excerpt: 'Null dereference after the saved filter is applied.',
          authorKind: 'human',
        }],
      },
      provenance: [{
        evidenceId: '',
        sourceKind: 'jira_comment',
        createdAt: '2026-08-02T12:00:00.000Z',
        authorKind: 'human',
      }],
    }))).toEqual(rejected('invalid-evidence-ref'))
  })

  it('rejects a schema-invalid record', () => {
    expect(evaluateKnowledgeReadiness(null)).toEqual(rejected('schema-invalid'))
    expect(evaluateKnowledgeReadiness({})).toEqual(rejected('schema-invalid'))
  })
})

describe('built closed records attach the readiness reducer', () => {
  it('stamps a human root-cause closure ready instead of a constant ready default', () => {
    expect(buildClosedDefectRecord(INPUT).knowledgeReadiness).toEqual(ready)
  })

  it('stamps a built record without reusable lessons incomplete', () => {
    expect(buildClosedDefectRecord(emptyBuiltInput()).knowledgeReadiness)
      .toEqual(incomplete('missing-reusable-lesson'))
  })

  it('stamps an automation-only built record incomplete', () => {
    expect(buildClosedDefectRecord({
      ...INPUT,
      observations: [automationObservation()],
      snapshot: closedSnapshot({
        triage: { reproductionState: 'not_reproduced', informationState: 'ready' },
      }),
    }).knowledgeReadiness).toEqual(incomplete('automation-only-unverified'))
  })

  it('stamps accepted ownership as ready when that is the only qualifying class', () => {
    expect(buildClosedDefectRecord({
      ...emptyBuiltInput(),
      ownerFeedback: acceptedOwnerFeedback(),
    }).knowledgeReadiness).toEqual(ready)
  })

  it('keeps validateClosedDefectRecord fail-closed on rejected secrets', () => {
    const record = {
      ...humanRootCause(),
      lessons: {
        ...humanRootCause().lessons,
        rootCause: [{
          ...humanRootCause().lessons.rootCause[0],
          excerpt: 'password: CustomerPass123',
        }],
      },
    }
    expect(validateClosedDefectRecord(record)).toEqual({
      ok: false,
      errors: expect.arrayContaining(['secret-scan-failed']),
    })
    expect(validateClosedDefectRecord(buildClosedDefectRecord(INPUT))).toEqual({
      ok: true,
      errors: [],
    })
  })

  it('still accepts an incomplete operational record', () => {
    const record = buildClosedDefectRecord(emptyBuiltInput())
    expect(record.knowledgeReadiness.status).toBe('incomplete')
    expect(validateClosedDefectRecord(record)).toEqual({ ok: true, errors: [] })
  })
})

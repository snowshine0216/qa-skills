import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { MAX_PROMPT_TOKENS, MAX_RESPONSE_TOKENS } from '../../lib/version-bundle.mjs'
import { reserveProposalBudget } from '../../lib/proposal/budget.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import {
  createProposalBundle, emptyLedger, FINGERPRINT, NOW, productionRequest, SHANGHAI_DAY_END, SHANGHAI_NEXT_DAY,
} from './fixtures.mjs'

const FIXTURE = JSON.parse(readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../fixtures/proposal-budget-boundaries.json'),
  'utf8',
))
const BUNDLE = createProposalBundle()

const seedReservations = (seed) => Array.from({ length: seed.count }, (_, index) => ({
  reservationId: `${seed.launchKind}-${seed.runId}-${index}`,
  issueFingerprint: sha256(`${seed.fingerprintPrefix ?? 'seed'}-${index}`),
  versionBundleId: BUNDLE.versionBundleId,
  launchKind: seed.launchKind,
  runId: seed.runId,
  now: seed.now ?? NOW,
  status: seed.status ?? 'completed',
  classificationSlot: seed.classificationSlot !== false,
  dispatched: true,
  decisionId: `decision-${index}`,
}))

const bindLedger = (rows = []) => rows.map((row) => ({
  ...row,
  issueFingerprint: row.issueFingerprint === 'pending' ? FINGERPRINT : row.issueFingerprint,
  versionBundleId: row.versionBundleId === 'pending' ? BUNDLE.versionBundleId : row.versionBundleId,
}))

const applyCase = (entry) => reserveProposalBudget({
  request: productionRequest({
    versionBundle: BUNDLE,
    ...entry.request,
    observedAttempt: entry.request?.observedAttempt,
  }),
  ledger: {
    reservations: [
      ...seedReservations(entry.seed ?? { count: 0, launchKind: 'production', runId: 'run-1' }),
      ...bindLedger(entry.ledger?.reservations),
    ],
    decisions: bindLedger(entry.ledger?.decisions),
    attempts: entry.ledger?.attempts ?? [],
  },
})

describe('reserveProposalBudget', () => {
  it('reserves a run/day/month slot before dispatch', () => {
    const result = reserveProposalBudget({ request: productionRequest({ versionBundle: BUNDLE }), ledger: emptyLedger() })

    expect(result.status).toBe('reserved')
    expect(result.dispatched).toBe(false)
    expect(result.reservation).toMatchObject({
      classificationSlot: true, dispatched: false, launchKind: 'production',
      shanghaiDay: '2026-08-14', shanghaiMonth: '2026-08',
      maxPromptTokens: MAX_PROMPT_TOKENS, maxResponseTokens: MAX_RESPONSE_TOKENS,
      versionBundleId: BUNDLE.versionBundleId,
    })
    expect(result.reservation).not.toHaveProperty('modelCall')
  })

  it('allows one transient retry without a second classification slot', () => {
    const initial = reserveProposalBudget({ request: productionRequest({ versionBundle: BUNDLE }), ledger: emptyLedger() })
    const retry = reserveProposalBudget({
      request: productionRequest({
        versionBundle: BUNDLE, reservationId: 'res-retry', attemptKind: 'retry',
        retryOfReservationId: initial.reservation.reservationId,
        observedAttempt: {
          attemptId: 'attempt-2', elapsedMs: 120000, promptTokens: 12000, responseTokens: 2000,
          estimatedCostUsd: 0.01, status: 'retrying',
        },
      }),
      ledger: {
        reservations: [initial.reservation],
        decisions: [],
        attempts: [{
          reservationId: initial.reservation.reservationId, attemptId: 'attempt-1', elapsedMs: 120000,
          promptTokens: 8000, responseTokens: 400, estimatedCostUsd: 0.02, status: 'transient_failure',
        }],
      },
    })
    const exhausted = reserveProposalBudget({
      request: productionRequest({
        versionBundle: BUNDLE, reservationId: 'res-retry-2', attemptKind: 'retry',
        retryOfReservationId: initial.reservation.reservationId,
      }),
      ledger: {
        reservations: [initial.reservation, retry.reservation],
        decisions: [],
        attempts: [
          { reservationId: initial.reservation.reservationId, attemptId: 'attempt-1', status: 'transient_failure', elapsedMs: 1000 },
          { reservationId: retry.reservation.reservationId, attemptId: 'attempt-2', status: 'transient_failure', elapsedMs: 1000 },
        ],
      },
    })

    expect(retry.status).toBe('reserved')
    expect(retry.reservation.classificationSlot).toBe(false)
    expect(retry.reservation.attemptId).not.toBe('attempt-1')
    expect(retry.reservation.estimatedCostUsd).toBe(0.01)
    expect(exhausted).toMatchObject({ status: 'rejected', reason: 'exhausted_transient_retry' })
  })

  it('keeps historical backfill counters isolated from production caps', () => {
    const fullProduction = {
      count: 2000, launchKind: 'production', runId: 'run-prod', now: NOW, fingerprintPrefix: 'prod',
    }
    const fullBackfill = {
      count: 2000, launchKind: 'historical_backfill', runId: 'run-backfill', now: NOW, fingerprintPrefix: 'backfill',
    }
    const backfill = reserveProposalBudget({
      request: productionRequest({
        versionBundle: BUNDLE, launchKind: 'historical_backfill', runId: 'run-backfill', reservationId: 'bf-1',
      }),
      ledger: { reservations: seedReservations(fullProduction), decisions: [], attempts: [] },
    })
    const production = reserveProposalBudget({
      request: productionRequest({ versionBundle: BUNDLE, reservationId: 'prod-new' }),
      ledger: { reservations: seedReservations(fullBackfill), decisions: [], attempts: [] },
    })

    expect(backfill.status).toBe('reserved')
    expect(backfill.reservation.launchKind).toBe('historical_backfill')
    expect(production.status).toBe('reserved')
    expect(production.reservation.launchKind).toBe('production')
  })

  it('reuses a fingerprint and version bundle without a second model slot', () => {
    const result = reserveProposalBudget({
      request: productionRequest({ versionBundle: BUNDLE }),
      ledger: {
        reservations: [],
        decisions: [{
          issueFingerprint: FINGERPRINT, versionBundleId: BUNDLE.versionBundleId,
          disposition: 'accepted', proposedQePOC: { accountId: 'jira-account-xuyin' },
        }],
        attempts: [],
      },
    })

    expect(result).toMatchObject({ status: 'reused', dispatched: false, reservation: null })
    expect(result.reusedDecision.disposition).toBe('accepted')
  })

  it('reconciles abandoned reservations instead of silently returning the slot', () => {
    const abandoned = {
      reservationId: 'res-1', issueFingerprint: FINGERPRINT, versionBundleId: BUNDLE.versionBundleId,
      launchKind: 'production', runId: 'run-1', now: NOW, status: 'abandoned',
      classificationSlot: true, dispatched: false, decisionId: null,
    }
    const silent = reserveProposalBudget({
      request: productionRequest({ versionBundle: BUNDLE }),
      ledger: { reservations: [abandoned], decisions: [], attempts: [] },
    })
    const reconciled = reserveProposalBudget({
      request: productionRequest({
        versionBundle: BUNDLE, action: 'reconcile', reservationId: 'res-1',
        decision: { disposition: 'human_review_required', abstentionReason: 'timeout' },
      }),
      ledger: { reservations: [abandoned], decisions: [], attempts: [] },
    })

    expect(silent).toMatchObject({ status: 'accounting_failure', reason: 'abandoned_reservation_unreconciled' })
    expect(reconciled.status).toBe('reconciled')
    expect(reconciled.reservation.decisionId).toEqual(expect.any(String))
    expect(reconciled.reservation.status).toBe('completed')
  })

  it('enforces exact fixture boundaries including Shanghai day rollover', () => {
    expect(FIXTURE.policy).toMatchObject({
      maxPromptTokens: 12000, maxResponseTokens: 2000, attemptTimeoutMs: 120000,
      classificationTimeoutMs: 250000, maxClassificationsPerRun: 25,
      maxClassificationsPerShanghaiDay: 100, maxClassificationsPerShanghaiMonth: 2000,
      timeZone: 'Asia/Shanghai',
    })
    for (const entry of FIXTURE.cases) {
      expect(applyCase(entry), entry.name).toMatchObject(entry.expected)
    }
    expect(applyCase({
      seed: { count: 100, launchKind: 'production', runId: 'run-day', now: SHANGHAI_DAY_END, fingerprintPrefix: 'day' },
      request: { now: SHANGHAI_NEXT_DAY, runId: 'run-next', reservationId: 'next-day' },
    }).status).toBe('reserved')
  })

  it('does not call a hosted model API', async () => {
    const source = await Promise.all([
      import('node:fs/promises').then((fs) => fs.readFile(new URL('../../lib/proposal/budget.mjs', import.meta.url), 'utf8')),
      import('node:fs/promises').then((fs) => fs.readFile(new URL('../../lib/proposal/ranking.mjs', import.meta.url), 'utf8')),
      import('node:fs/promises').then((fs) => fs.readFile(new URL('../../lib/proposal/decision.mjs', import.meta.url), 'utf8')),
    ])
    expect(source.join('\n')).not.toMatch(/\bfetch\s*\(|openai|anthropic|hostedModel/i)
  })
})

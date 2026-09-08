import { freeze } from './proposal.mjs'

export function detectionReplay(overrides = {}) {
  const { faulty, corrected, ...rest } = overrides
  return freeze({
    source: 'recorded-check',
    faulty: {
      artifactId: 'art-1',
      digest: 'digest-faulty',
      checkId: 'chk-1',
      conditions: { surface: 'api' },
      result: 'fail',
      ...(faulty ?? {}),
    },
    corrected: {
      artifactId: 'art-1',
      digest: 'digest-corrected',
      checkId: 'chk-1',
      conditions: { surface: 'api' },
      result: 'pass',
      ...(corrected ?? {}),
    },
    ...rest,
  })
}

export function processRehearsal(overrides = {}) {
  const { identities, ...rest } = overrides
  return freeze({
    source: 'recorded-check',
    kind: 'execution-selection',
    previouslyMissedCheckSelected: true,
    adverseSignalReachedDecision: false,
    identities: {
      checkId: 'chk-1',
      decisionId: 'dec-1',
      conditions: { surface: 'api' },
      ...(identities ?? {}),
    },
    ...rest,
  })
}

export function repairRestoration(overrides = {}) {
  return freeze({
    identityRestored: true,
    completenessRestored: true,
    scope: { artifacts: ['lib-a'] },
    ...overrides,
  })
}

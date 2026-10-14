import { sha } from './installation.mjs'
export const target = { artifact: 'installed-build-1', environment: 'controlled-library', configuration: 'desktop-mobile-v1' }
export const at = '2026-10-16T10:00:00+08:00'
export function bundle(sourceKey = 'installed:manual-1', statuses = ['pass', 'pass', 'pass']) {
  const checks = ['repro', 'regression-1', 'regression-2'].map((id, index) => ({ id,
    purpose: index ? 'regression' : 'original-symptom', required: true, applicable: true,
    oracle: 'Prompt succeeds', applicabilitySource: 'explicit controlled agreed scope' }))
  return { input: { apiVersion: 'q4-workflow/v1', permitted: true, actor: 'fixture-operator',
    sourceKey, jiraKey: 'BCIN-1', symptom: 'Prompt fails', expectedBehavior: 'Prompt succeeds',
    trackedFixes: ['fixture/repository#1', 'fixture/repository#2'],
    executionFingerprint: 'installed-supplied/v1', evidenceFingerprint: 'sanitized-retained/v1',
    scope: 'original symptom and two required regressions', target, checks },
    observations: Object.fromEntries(checks.map((check, i) => [check.id, { status: statuses[i],
      observed: statuses[i] === 'pass' ? 'Prompt succeeds' : 'Prompt remains failed', target,
      ...(statuses[i] === 'blocked' ? { blocker: { known: true, reason: 'Controlled prerequisite missing', source: 'fixture' } } : {}),
      evidence: [{ sanitized: true, content: check.id, sha256: sha(check.id), target }] }])) }
}
export const review = (read, sourceKey, action = 'accept') => ({ id: read.id, expectedRevision: read.headRevisionId,
  revisionId: read.resultRevisionId, digest: read.digest, sourceKey, action, reviewer: 'synthetic-reviewer',
  reviewedAt: '2026-10-16T10:20:00+08:00' })

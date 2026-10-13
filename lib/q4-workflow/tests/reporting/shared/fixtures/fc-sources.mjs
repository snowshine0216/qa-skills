import { runFixConfirmation } from '../../../../../../skills/fix-confirmation/scripts/lib/domains/confirmation/workflow.mjs'
import { projectVerdict } from '../../../../../../skills/fix-confirmation/scripts/lib/domains/confirmation/verdict.mjs'
import { reviewExactRevision } from '../../../../review/workflow.mjs'
import { digestBytes } from '../../../../evidence/codec.mjs'
import { resources } from '../../../resources/fixtures.mjs'

export async function fcSource(store, index, status, reviewedAt = '2026-10-14T10:02:00+08:00') {
  const id = `work-${index}`
  const target = { artifact: `build-${index}`, environment: 'fixture-Library', configuration: 'fixture-config' }
  const checks = [{ id: 'repro', purpose: 'original-symptom', required: true, applicable: true,
    oracle: 'Prompt succeeds', applicabilitySource: 'fixture agreed scope' }]
  const input = { apiVersion: 'q4-workflow/v1', permitted: true, workId: id, sourceKey: `fixture:fc:${index}`,
    actor: 'fixture-operator', taskKind: 'customer-defect', jiraKey: index < 3 ? 'TEST-1' : `TEST-${index}`,
    symptom: 'Prompt fails', expectedBehavior: 'Prompt succeeds', scope: 'fixture agreed scope', target, checks }
  const executor = async () => {
    if (status === 'interrupted') throw Object.assign(new Error('Fixture interruption'), { name: 'AbortError' })
    const content = `Synthetic ${id} ${status}`
    return { status, observed: `Fixture ${status}`, target,
      ...(status === 'blocked' ? { blocker: { known: true, reason: 'Fixture prerequisite', source: 'fixture' } } : {}),
      eventTime: { state: 'known', value: '2026-10-14T10:00:00+08:00', source: 'fixture check journal' },
      evidence: [{ content, sha256: digestBytes(content), sanitized: true, target }] }
  }
  await runFixConfirmation(input, { store, executor, clock: () => '2026-10-14T10:00:00+08:00' })
  const original = await store.read(id)
  const saved = await store.append({ id, kind: 'fc-work', expectedRevision: original.revisionId, sourceKey: `fixture:resource:${index}`,
    actor: 'fixture-operator', recordedAt: '2026-10-14T10:01:00+08:00',
    payload: { ...original.snapshot, resourceImports: [resources()] } })
  if (status !== 'interrupted') await reviewExactRevision({ id, expectedRevision: saved.revisionId, revisionId: saved.revisionId,
    digest: saved.digest, sourceKey: `fixture:fc:review:${index}`, reviewer: 'fixture-reviewer', action: 'accept',
    reviewedAt }, { store, confirmationPolicy: snapshot => projectVerdict(snapshot) === 'confirmed' })
  const head = await store.read(id)
  return { id, revisionId: head.revisionId, digest: head.digest }
}

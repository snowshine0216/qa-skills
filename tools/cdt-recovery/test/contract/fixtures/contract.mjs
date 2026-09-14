import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { validateContract } from '../../../scripts/lib/contract/schema.mjs';

export const hash = 'a'.repeat(64);
export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../../../..');
export const requirementIds = Array.from({ length: 15 }, (_, index) => `R${String(index + 1).padStart(2, '0')}`);
export const stageIds = Array.from({ length: 8 }, (_, index) => String(index));
export const planPaths = ['docs/plans/2026-09-12-customer-defect-trends-recovery.md', ...['data-and-ui-implementation', 'fresh-session-start', 'plan-quality-review', 'quantitative-implementation',
  'requirements-and-evidence', 'stage-delivery-implementation', 'workflow-hardening', 'worktree-disposition'].map((name) => `docs/plans/customer-defect-trends-recovery/${name}.md`)];
export const baselineEntries = requirementIds.map((id) => ({ id, acceptanceText: `Accepted ${id} baseline`, acceptanceTextDigest: createHash('sha256').update(`Accepted ${id} baseline`).digest('hex') }));
export const fixtureSourceText = baselineEntries.map(({ id, acceptanceText }) => `| ${id} | source | ${acceptanceText} | 0 |`).join('\n');
export const fixtureSourceSha = createHash('sha256').update(fixtureSourceText).digest('hex');

const makeStage = (id) => ({
  milestone: `Stage ${id} milestone`, branch: `codex/cdt-recovery-s${id}`, dependencies: id === '0' ? [] : [String(Number(id) - 1)], workItems: [`S${id}.1`],
  handoffPath: 'docs/handoffs/recovery.md', transitionReceiptPath: `docs/handoffs/evidence/recovery/s${id}/transition-receipt.json`,
  ownedChanges: [{ path: `stage-${id}/`, disposition: 'proposed' }],
  automated: [{ id: `A${id}.1`, argv: ['node', '--test'], cwd: '.', expectedTests: ['contract'], assertions: { exitCode: 0, minimumTests: 1 } }],
  visual: [{ id: `E${id}.1`, urlState: '/', viewport: { width: 1280, height: 720 }, actions: ['open'], expectedVisibleClaims: ['milestone'], artifactKinds: ['png'] }],
  mandatorySourceAttempts: [], decisionRefs: id === '2' ? ['D-NAV-01'] : [], rollback: 'Revert only the stage-owned candidate.',
});

export function makeRecoveryContract() {
  return { schema: 'cdt-stage-contract/v1',
    workstreamId: 'customer-defect-trends-recovery',
    revision: 1,
    approvedPlan: { path: planPaths[0], sha256: hash,
      approvalRef: 'user-message:stage-0', approvalScope: 'stage-0-workflow-only',
      digestSet: planPaths.map((path, index) => ({ path, sha256: path === planPaths[5] ? fixtureSourceSha : index === 0 ? hash : 'b'.repeat(64), disposition: 'existing' })),
    },
    requirementBaseline: { sourcePath: planPaths[5], sourceSha256: fixtureSourceSha, entries: baselineEntries.map((row) => ({ ...row })) },
    requirements: requirementIds.map((id) => ({ id, sourceRef: `requirements.md#${id.toLowerCase()}`,
      acceptanceTextDigest: baselineEntries.find((entry) => entry.id === id).acceptanceTextDigest,
      stages: id === 'R15' ? stageIds : ['0'], disposition: 'accepted',
    })),
    reference: { manifestPath: 'docs/design/reference/manifest.json', sha256: hash },
    repo: { rootIdentity: 'qa-skills', integration: 'codex/cdt-recovery', finalBase: 'main' },
    personalRepository: { rootIdentity: '/Users/test/.agents', stageBranch: 'codex/cdt-stage-workflow-s0',
      integration: 'codex/cdt-stage-workflow', baseCommit: '1'.repeat(40), installedRoot: '/Users/test/.agents',
      ownedPaths: ['skills/implementation-plan/', 'skills/stage-done/'] },
    decisionGates: [{ id: 'D-NAV-01', topic: 'A/B navigation and Statistics retention',
      status: 'pending-user-decision', requiredBeforeStage: '2', userDecisionRef: null, stage0ApprovalApplies: false }],
    pathCatalog: stageIds.map((id) => ({ path: `stage-${id}/`, disposition: 'proposed', purpose: `Stage ${id} owner` })),
    stageOrder: stageIds,
    stages: Object.fromEntries(stageIds.map((id) => [id, makeStage(id)])),
    amendments: [],
    modelPolicy: { role: 'implementer', model: 'gpt-5.6-sol', reasoningEffort: 'high',
      fallback: 'forbidden-without-user-change', userDecisionRef: 'user-message:model-choice', configurationDigest: hash },
  }
}

export function expectContractIssue(contract, code, path) {
  expect(validateContract(contract)).toMatchObject({ valid: false,
    issues: expect.arrayContaining([expect.objectContaining(path ? { code, path } : { code })]) })
}

import { readContext } from '../../../../../lib/qa-plans/readContext.mjs';

export function qaPlansSeed(context) {
  const { featureKey, plan, run } = context;
  const state = run.runState;
  const detail = state.reason ?? state.currentCase ?? state.detail ?? '';
  const status = state.status === 'finished' ? 'Finished run; report remaining gaps as written.'
    : 'Run is incomplete. Keep results provisional and retain pending work.';
  return [
    `# Feature: ${featureKey}`,
    `Source: qa-plans / ${context.runId}`,
    `Run state: ${state.status}${detail ? `: ${detail}` : ''}`,
    status,
    'Preserve exit criteria, blockers, suspected findings, next actions and human verdicts; candidate rows do not imply approval.',
    '## Structured plan and live results',
    '```json', JSON.stringify({ plan, run }, null, 2), '```',
    ...context.documents.map(document => `## Source: ${document.relativePath}\n\n${document.text}`),
  ].join('\n\n');
}

export async function resolveQaPlansArtifact({ featureKey, qaPlansRunDir, qaPlansPlanDir }) {
  const context = await readContext({ runDir: qaPlansRunDir, featureKey, planDir: qaPlansPlanDir });
  return {
    featureKey, source: 'qa-plans', plannerRunRoot: context.featureDir,
    plannerRunDir: null, planPath: context.plan.filePath,
    summaryPath: null, qaPlansRunDir: context.runDir, runId: context.runId,
    featureMetadata: { release: context.plan.header.release, qa_owner: context.plan.header.owner },
    knownLimitations: context.run.findings.filter(row => row.state !== 'recovered')
      .map(row => `${row.finding} — ${row.kind}; ${row.state}; next: ${row.nextAction}${row.verdict ? `; verdict: ${row.verdict}` : ''}`),
    seedMarkdown: qaPlansSeed(context),
  };
}

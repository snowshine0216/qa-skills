// Loop C (ADR 0061 decision 4): the spawn manifest asking the improver agent for proposals after a run. Pure.
// The orchestrator dispatches it (CLAUDE.md Spawn Bridge); `explore.mjs improve-resume <exploreDir>` reads the result.
import { join } from 'node:path';
import { buildDispatchRequest } from '../../../../lib/dispatchEnvelope.mjs';

export const IMPROVER = 'qa-test-explore-improver';

const TASK = (input, output) => [
  `Read ${input}: one qa-test-explore run (classes, replay labels, deferred classes, stopped or invalid runs, the controls`,
  'the explorer reached and the ones it never reached, the classes the owner triaged noise or tool, and the plan\'s behavior',
  'model path when there is one). Propose concrete improvements to the report-editor profile or the replay tool: new custom',
  'actions for controls never reached, new properties from model rules, oracle or signature fixes for false alarms, tool',
  `fixes for invalid sessions. Write ${output} as markdown: one numbered proposal per section with Problem (evidence from`,
  'the input), Change (files and the test that would show it), Risk. Never change the safety fence, the URL boundary, the',
  'account rules or the evidence rule, and never propose filing or sending anything: those need the owner, not a proposal.',
].join(' ');

export function buildImproveManifest({ runId, exploreDir }) {
  const input = join(exploreDir, 'improve', 'input.json');
  const output = join(exploreDir, 'improve', 'proposals.md');
  const request = buildDispatchRequest({ agentName: IMPROVER, args: { label: `improve:${runId}`, task: TASK(input, output), output_file: output } });
  return Object.freeze({
    apiVersion: 'qa-test-explore/v1', kind: 'ImproveManifest', runId, exploreDir,
    resume: `node skills/qa-test-explore/scripts/explore.mjs improve-resume ${exploreDir}`,
    requests: [{ ...request, input, output }],
  });
}

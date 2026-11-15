// Script-fix funnel and unauthorized-change flags, from filtered TC rows.
import { pct, share } from '../format.js';
import { fixFunnel, riskyFlags } from '../model/panels.js';
import { barList, panel } from './primitives.js';

const funnelPanel = (tcs) => {
  const funnel = fixFunnel(tcs);
  const rows = funnel.map((step, i) => ({
    label: step.step,
    n: step.n,
    tone: i === funnel.length - 1 ? 'ok' : 'accent',
    stepRate: i === 0 ? null : share(step.n, funnel[i - 1].n),
  }));
  return panel(
    'Fix funnel (one row per TC handed to the Fix Bot)',
    barList(rows, {
      max: Math.max(1, funnel[0].n),
      detail: (row) => (row.stepRate === null ? '' : `${pct(row.stepRate)} of prev`),
      label: 'Fix funnel steps',
    }),
    'Gap between “Local 3/3 green” and “Stays green” = what the bot claims vs what holds in CI.',
  );
};

const flagsPanel = (tcs) => {
  const u = riskyFlags(tcs);
  return panel(
    `Risky changes in ${u.prs} fix PRs`,
    barList(
      u.flags.map((f) => ({ label: f.flag, n: f.n, tone: f.n ? 'fail' : 'mute', approved: f.approved })),
      { max: Math.max(1, ...u.flags.map((f) => f.n + f.approved)), detail: (row) => `${row.approved} approved`, label: 'Unapproved risky changes by type' },
    ),
    'Bars count unapproved changes. “Approved” = listed in the run’s approved assertion table.',
  );
};

export const renderFix = (filtered) => `<div class="two-col">${funnelPanel(filtered.tcs)}${flagsPanel(filtered.tcs)}</div>`;

// Headline counts per function (owner 2026-11-17): on each Overview card and at the top of each tab.
// Pure HTML from /api/functions → counts. Every count follows the page's span and filters.
import { esc, whole } from '../format.js';

const keysText = (c) => (c.keys?.length ? c.keys.join(', ') : 'none in this span');
// Automation fix (SPEC-verify-areview-cost §4.3): split by origin; the proposal count lists the owner's reasons (D7).
const byOrigin = (c) => `direct ${whole(c.parts.direct)} · automation-review ${whole(c.parts.areview)}`;
const reasonsText = (c) => [`automation-review · ${whole(c.parts.withReason)} with a reason`, ...c.reasons.map((r) => `${r.tc}: ${r.reason}`)].join(' · ');

export const COUNTS = Object.freeze({
  // SPEC areview-tab-disclosure D1: the Automation review counts, in this order.
  'regression-defects': { label: 'Defects AI discovered', sub: () => 'ai-discovered · Regression = Yes' },
  'jobs-reviewed': { label: 'Jobs reviewed', sub: (c) => `Jenkins jobs · ${whole(c.parts.pipelineRuns)} pipeline runs · ${whole(c.parts.failedTcs)} failed TCs` },
  'hand-repros': { label: 'Hand repros done (by TC)', sub: (c) => `distinct TCs with a hand verdict · ${whole(c.parts?.checks ?? c.value)} hand checks` },
  'fixes-attempted': { label: 'TC fixes attempted', sub: byOrigin },
  'fix-prs-opened': { label: 'PRs opened (one PR can fix several TCs)', sub: byOrigin },
  'fixes-merged': { label: 'TC fixes merged', sub: byOrigin },
  'fix-proposal-only': { label: 'Proposal only', sub: reasonsText },
  'verified-pass': { label: 'Defects verified: pass', sub: () => 'ai-verify-pass' },
  'verified-fail': { label: 'Defects verified: failed', sub: () => 'ai-verify-failed · not fixed, environment behind or PR not merged' },
  'verified-block': { label: 'Defects verified: blocked', sub: () => 'ai-verify-blocked · fell back to a person' },
  'features-plan-approved': { label: 'Features with an approved plan', sub: keysText },
  'features-tested': { label: 'Features tested with qa-test-run', sub: keysText },
  'new-feature-defects': { label: 'New-feature defects found by AI', sub: () => 'ai-discovered · Regression = Found by new feature testing' },
  'new-feature-leaked': { label: 'New-feature defects leaked', sub: (c) => `confirmed escapes · plan ${whole(c.parts.plan)} · run ${whole(c.parts.run)} · other ${whole(c.parts.other)}` },
  'formal-plans': { label: 'Plans with a behavior model', sub: () => 'qa-test-plan folders with model/ or a coverage record' },
  'pbt-runs': { label: 'PBT runs', sub: () => 'Bombadil explorations with a summary.json' },
  'backlog-open': { label: 'Open base backlog rows', sub: () => 'every surface, BG-n rows still open' },
});

const countItem = (c) => {
  const meta = COUNTS[c.id] ?? { label: c.id, sub: () => '' };
  return `<div class="fn-count"><dt>${esc(meta.label)}</dt><dd>${whole(c.value)}</dd><dd class="fn-count-sub">${esc(meta.sub(c))}</dd></div>`;
};

export const countStrip = (fn) => (fn.counts?.length ? `<dl class="fn-counts">${fn.counts.map(countItem).join('')}</dl>` : '');

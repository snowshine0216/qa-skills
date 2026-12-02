// Defect verify outcomes: the cards at the top of the tab (outcomeCards) and the "Why it did not pass" panels (whySection). Pure HTML from the
// /api/functions defectVerify.outcomes block (defectVerifyOutcomes.mjs). Every card is a share of the defects AI
// tried (latest verdict per defect), so the five outcomes add up to Tried. Each why panel lists its categories,
// most first, with a share bar and the defects as Jira links (the recorded reason is the link's tooltip).
import { esc, pct, whole } from '../format.js';
import { JIRA_BROWSE } from './jira.js';

const CARDS = Object.freeze({
  fixed: ['Verified fixed', 'ok', (p) => `held ${whole(p.held)} · awaiting owner ${whole(p.awaitingOwner)} · reopened ${whole(p.reopened)}`],
  notFixed: ['Still reproduces', 'fail', () => 'not fixed · re-verified on the next fix'],
  blocked: ['Blocked', 'block', () => 'tried, could not finish · a person unblocks'],
  skipped: ['Skipped', 'pending', (p) => `fix not in env ${whole(p.notInEnv)} · no env configured ${whole(p.noEnv)}`],
  notTestable: ['Not AI-testable', 'muted', () => 'out of AI reach · never retried'],
  other: ['Other', 'pending', () => 'pilot run or no verdict'],
});

const WHY = Object.freeze({
  blocked: ['Why blocked', 'block', 'from each latest run’s blocked reason'],
  reopened: ['Why it came back', 'fail', 'a pass that reopened or was moved back, and fixes that still reproduce'],
  skipped: ['Why skipped', 'pending', 'the build-inclusion step that stopped the run'],
  notTestable: ['Why not AI-testable', 'muted', 'the category the run recorded'],
});

const CATEGORIES = Object.freeze({
  'feature-flag': 'Fix gated off by a feature flag', access: 'Credentials, account or permission', data: 'Test data or object missing',
  'env-down': 'Env unreachable or unstable', 'inclusion-unknown': 'Could not tell if the fix is in the build', other: 'Other reason',
  'not-recorded': 'No reason recorded', reopened: 'Reopened after an AI pass', 'owner-rejected': 'Owner moved an AI pass back',
  'still-reproduces': 'AI found it still reproduces', WAITING_FOR_BUILD: 'Fix build not out yet', AWAIT_ENV_UPGRADE: 'Env not upgraded to the fix build',
  NO_ENV: 'No env configured for the repro host', 'unsupported-surface': 'Unsupported surface (mobile, desktop…)', 'needs-hardware': 'Needs hardware',
  'needs-human-judgement': 'Needs human judgement', 'third-party': 'Third-party system',
});

const share = (n, of) => (of ? pct(n / of) : '—');
const ofTried = (n, tried) => `${share(n, tried)} of tried`;

const card = (tried) => (c) => {
  const [label, tone, sub] = CARDS[c.id] ?? [c.id, 'pending', () => ''];
  return `<div class="fn-count dv-out dv-out-${tone}"><dt>${esc(label)}</dt><dd>${whole(c.value)} <small>${esc(ofTried(c.value, tried))}</small></dd>
    <dd class="fn-count-sub">${esc(sub(c.parts ?? {}))}</dd></div>`;
};

const triedCard = (tried) => `<div class="fn-count dv-out dv-out-tried"><dt>Defects AI tried to verify</dt><dd>${whole(tried)}</dd>
    <dd class="fn-count-sub">distinct defects with a defect-verify run · latest verdict counts</dd></div>`;

// The share strip under the cards: one segment per outcome, the same tones; text stays in the cards.
const strip = ({ tried, cards }) => `<div class="dv-out-bar" role="img" aria-label="${esc(cards.map((c) => `${CARDS[c.id]?.[0] ?? c.id} ${c.value}`).join(', '))} of ${tried} tried">${cards
  .filter((c) => c.value).map((c) => `<span class="dv-seg dv-out-${CARDS[c.id]?.[1] ?? 'pending'}" style="flex-grow:${c.value}" title="${esc(`${CARDS[c.id]?.[0] ?? c.id}: ${c.value} (${share(c.value, tried)})`)}"></span>`).join('')}</div>`;

const keyLink = ({ key, detail }) => `<a class="mono jira-link" href="${JIRA_BROWSE}${encodeURIComponent(key)}" target="_blank" rel="noopener noreferrer"${detail ? ` title="${esc(detail)}"` : ''}>${esc(key)}</a>`;

const categoryRow = (total) => (c) => `<li><div class="dv-why-head"><span>${esc(CATEGORIES[c.id] ?? c.id)}</span><b>${whole(c.defects.length)}</b></div>
    <span class="dv-why-bar" aria-hidden="true"><span style="width:${share(c.defects.length, total)}"></span></span>
    <span class="dv-why-keys">${c.defects.map(keyLink).join(' ')}</span></li>`;

const whyPanel = (g) => {
  const [title, tone, note] = WHY[g.id];
  const body = g.categories.length
    ? `<ul class="dv-why-list">${g.categories.map(categoryRow(g.total)).join('')}</ul>`
    : '<p class="note">None in this span.</p>';
  return `<article class="dv-why dv-out-${tone}"><h3>${esc(title)} <b>${whole(g.total)}</b></h3><p class="note">${esc(note)}</p>${body}</article>`;
};

/** outcomes → the cards and share strip that open the tab (in place of the Jira-label counts), '' when none. */
export const outcomeCards = (outcomes) => (outcomes?.tried
  ? `<dl class="fn-counts dv-out-cards" aria-label="Defects AI tried to verify, by latest outcome">${triedCard(outcomes.tried)}${outcomes.cards.map(card(outcomes.tried)).join('')}</dl>
    ${strip(outcomes)}` : '');

/** outcomes → the "Why" section (blocked, came back, skipped, not testable), '' when none. */
export const whySection = (outcomes) => {
  if (!outcomes?.tried) return '';
  return `<section class="section dv-outcomes" aria-labelledby="h-dv-why">
    <div class="section-head"><h2 id="h-dv-why">Why it did not pass</h2><p>Each defect counts once, by its latest run in this span. Click a key to open it in Jira; hover it for the recorded reason.</p></div>
    <div class="dv-why-grid">${outcomes.why.map(whyPanel).join('')}</div></section>`;
};

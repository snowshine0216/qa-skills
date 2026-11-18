// Evidence panel (spec §4.7): plan, run and session evidence for one defect or one run finding.
// Pure HTML. In the real build each path opens in the read-only viewer; here it is shown as a path.
import { esc, jiraLink } from '../format.js';

const file = (path, label) => (path
  ? `<li><button type="button" class="link-button" data-open="${esc(path)}">${esc(label ?? path.split('/').slice(-2).join('/'))}</button> <span class="mono note">${esc(path)}</span></li>`
  : '');
const none = (text = 'none') => `<li class="note">${esc(text)}</li>`;
const list = (items, empty) => `<ul class="evidence-list">${items.filter(Boolean).join('') || none(empty)}</ul>`;

const answersBlock = (answers) => (answers.length
  ? `<p class="note">Your answers: ${answers.map((a) => `${esc(a.field)} → <b>${esc(a.to)}</b>${a.reason ? ` (“${esc(a.reason)}”)` : ''}`).join('; ')}</p>` : '');

const planSection = (plan) => `<section class="evidence-section"><h3>Plan</h3>
    ${list([
      plan.frozen ? file(plan.frozen, `Frozen draft (${plan.provenance})`) : '',
      ...plan.closest.map((c) => `<li>Closest frozen case by title, not confirmed: <b class="mono">${esc(c.tc)}</b> ${esc(c.title)} <span class="note">score ${c.score}</span></li>`),
    ], 'No frozen draft for this feature (planned before the freeze step). The plan folder is still listed in the real build.')}
  </section>`;

const runBlock = (r) => (r.unread
  ? `<details class="evidence-run"><summary>${esc(r.run)} <span class="chip chip-pending">older format, not read</span></summary>${list([file(r.ref, 'Run folder')])}</details>`
  : `<details class="evidence-run" ${r.linked ? 'open' : ''}><summary>${esc(r.run)}${r.linked ? ` <span class="chip chip-ok">reported as ${esc(r.linked.issue)}</span>` : ' <span class="chip chip-fail">not reported</span>'}</summary>
      ${list([
        file(r.ref, 'Run report (test-results.md)'),
        r.linked ? `<li><b>${esc(r.linked.issue)}</b> ${esc(r.linked.title)} <span class="note">match not confirmed yet: a card in Needs your input asks</span></li>` : '',
        r.linked ? file(r.linked.file, `Issue file ${r.linked.issue}`) : '',
        r.linked ? file(r.linked.audit, `Issue audit ${r.linked.issue}`) : '',
        ...(r.linked?.cases ?? []).map((c) => file(c.audit, `Case audit ${c.tc} (steps, expected, actual, screenshots)`)),
        ...r.closestCases.filter((c) => c.audit).map((c) => file(c.audit, `Case audit ${c.tc} (closest case by title, not confirmed)`)),
        ...r.excluded.map((x) => `<li>The run saw something similar and excluded it: <b>${esc(x.id)}</b> ${esc(x.title)} ${file(x.ref, 'open')}</li>`),
        ...r.shots.map((s) => file(s, 'Screenshot')),
      ])}
      <h4>Session</h4>
      ${list([
        ...r.receipts.map((x) => `<li>Session <span class="mono">${esc(x.session)}</span> · model ${esc(x.model)} ${file(x.file, 'receipt')}
          <span class="note">Transcript: <span class="mono">~/.claude/projects/…/${esc(x.session)}.jsonl</span></span>
          <button type="button" class="ghost-button small" data-copy="${esc(x.session)}">Copy id</button></li>`),
        r.brief ? file(r.brief, 'Lane brief (the prompt the lane got)') : '',
      ], 'No session receipt in this run folder (runs before 2026-11-17 did not stamp one).')}
    </details>`);

export const defectEvidence = (b) => `<header class="dialog-head">
    <div><p class="eyebrow">Evidence</p><h2 id="evidence-title">${jiraLink(b.key)} ${esc(b.title)}</h2>
      <p class="note">${esc(b.feature)} · ${esc(b.resolution)} · escape ${esc(b.escape)}${b.missedAt ? `, missed at ${esc(b.missedAt)}` : ''}</p>
      ${answersBlock(b.answers)}</div>
    <button type="button" class="ghost-button" data-close>Close</button>
  </header>
  ${b.runs.some((r) => r.linked) && b.missedAt === 'plan' ? `<p class="proto-callout">The run reported this as ${esc(b.runs.find((r) => r.linked).linked.issue)}, but your answer says missed at plan. Once you confirm the match, a card asks whether to change missed-at to <b>filing</b>.</p>` : ''}
  ${planSection(b.plan)}
  <section class="evidence-section"><h3>Runs of ${esc(b.feature)}</h3>${b.runs.map(runBlock).join('')}</section>`;

export const findingEvidence = (i) => {
  const runRef = i.ref.replace(/\/findings\/issues\/.*$/, '');
  return `<header class="dialog-head">
    <div><p class="eyebrow">Evidence</p><h2 id="evidence-title">${esc(i.issue)} ${esc(i.title)}</h2>
      <p class="note">${esc(i.run)} · product (${esc(i.kind)}) · ${esc(i.severity)} · cases ${esc(i.cases)}</p></div>
    <button type="button" class="ghost-button" data-close>Close</button>
  </header>
  <section class="evidence-section"><h3>Run</h3>${list([
    file(i.ref, `Issue file ${i.issue}`), file(`${runRef}/audit/${i.issue}.md`, `Issue audit ${i.issue}`),
    ...(i.cases.match(/TC-\d+/g) ?? []).map((tc) => file(`${runRef}/audit/cases/${tc}.md`, `Case audit ${tc}`)),
    file(`${runRef}/test-results.md`, 'Run report'),
  ])}</section>`;
};

export const viewerNote = (path) => `<p class="proto-callout">In the real build this opens <span class="mono">${esc(path)}</span> in a read-only viewer: Markdown as plain text, screenshots inline. Only files under <span class="mono">output/qa-test-run/</span> and <span class="mono">output/qa-test-plan/</span> can be opened.</p>`;

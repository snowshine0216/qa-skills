// Cost · time · model block for one function: totals strip, per-skill table, turnaround.
import { days, dur, esc, pct, tokens, usd } from '../format.js';
import { chip, modelChips } from './primitives.js';

const stat = (label, value, detail = '') =>
  `<div class="stat"><span class="stat-label">${esc(label)}</span><span class="stat-value">${value}</span>${detail ? `<span class="stat-detail">${detail}</span>` : ''}</div>`;

const coverageText = ([k, n]) => `${pct(k / n)} <small>${k}/${n} sessions</small>`;

const totalsStrip = (fn) => {
  const t = fn.totals;
  const shared = t.sharedFunction.sessions
    ? `<p class="note">Includes ${t.sharedFunction.sessions} sessions, ${usd(t.sharedFunction.usd)}: ${esc(t.sharedFunction.note)}.</p>`
    : '';
  return `<div class="stat-row">
      ${stat('Spend (reported)', usd(t.usd))}
      ${stat('AI active time', dur(t.activeMs), 'model + tool time, not waiting')}
      ${stat('Cost coverage', coverageText(t.coverage))}
      ${stat('Models', modelChips([...new Set(fn.skills.flatMap((s) => s.models))]))}
    </div>${shared}`;
};

const skillRow = (s) => `<tr>
    <th scope="row"><b>${esc(s.skill)}</b>${s.isNew ? ` ${chip('new stamp', 'ok')}` : ''}<br><span class="note">${esc(s.runtime)}</span></th>
    <td>${modelChips(s.models)}</td>
    <td class="num">${s.sessions}</td>
    <td class="num">${coverageText(s.coverage)}${s.state === 'partial' ? `<br>${chip('partial', 'pending')}` : ''}</td>
    <td class="num">${usd(s.usd)}</td>
    <td class="num">${usd(s.perSuccess)}<br><span class="note">per ${esc(s.perSuccessUnit)}</span></td>
    <td class="num">${usd(s.perRun)}</td>
    <td class="num">${tokens(s.tokensPerSuccess)}</td>
    <td class="num">${dur(s.activePerRunMs)}</td>
    <td class="num">${dur(s.activePerSuccessMs)}</td>
  </tr>${s.reason ? `<tr class="subrow"><td colspan="10" class="note">${esc(s.skill)}: ${esc(s.reason)}</td></tr>` : ''}`;

const skillTable = (fn) => `<div class="table-scroll"><table class="cost-table">
    <caption>Per skill. Spend is counted once per session; a session shared by two skills counts only in the function total above.</caption>
    <thead><tr>
      <th scope="col">Skill</th><th scope="col">Models</th><th scope="col" class="num">Sessions</th>
      <th scope="col" class="num">Coverage</th><th scope="col" class="num">Spend</th>
      <th scope="col" class="num">Cost / success</th><th scope="col" class="num">Cost / run</th>
      <th scope="col" class="num">Tokens / success</th><th scope="col" class="num">Active / run</th>
      <th scope="col" class="num">Active / success</th>
    </tr></thead>
    <tbody>${fn.skills.map(skillRow).join('')}</tbody>
  </table></div>`;

const turnaroundItem = (t) => {
  if (t.state === 'unavailable') return `<li><span>${esc(t.label)}</span><span class="muted">— ${esc(t.reason)}</span></li>`;
  const tooFew = t.n < 5 ? ` ${chip('too few', 'pending')}` : '';
  return `<li><span>${esc(t.label)}</span><span><b>${days(t.median)}</b> median · p75 ${days(t.p75)} · n ${t.n}${tooFew}</span></li>`;
};

export const costBlock = (fn) => `
  <section class="section" aria-labelledby="h-${fn.id}-cost">
    <div class="section-head"><h2 id="h-${fn.id}-cost">Cost · time · model</h2>
      <p>Reported cost and active time only, never estimated. Runs from 2026-11-16 on (session stamps); pending runs are left out.</p></div>
    ${totalsStrip(fn)}
    ${skillTable(fn)}
    <h3 class="spaced">Turnaround</h3>
    <ul class="turnaround">${fn.turnaround.map(turnaroundItem).join('')}</ul>
  </section>`;

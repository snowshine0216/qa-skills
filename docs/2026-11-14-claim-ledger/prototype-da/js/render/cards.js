// Needs your input: match cards and the re-step card (spec §4.3). Pure HTML; buttons do nothing here.
import { esc, jiraLink } from '../format.js';

const candidate = (c) => `<li><button type="button" class="bar-button">Same as ${esc(c.key)}</button>
    ${jiraLink(c.key)} <span class="note">score ${c.score} · ${esc(c.escape)}</span><br><span class="card-sub">${esc(c.summary)}</span></li>`;

export const matchCard = (i) => `<article class="queue-card proto-new">
    <p class="eyebrow">Which Jira defect is this? · ${esc(i.run)} · ${esc(i.issue)}</p>
    <h3>${esc(i.title)}</h3>
    <p class="note">product (${esc(i.kind)}) · cases ${esc(i.cases)} · no Jira key in the issue file or the filing table</p>
    ${i.candidates.length ? `<ul class="candidates">${i.candidates.map(candidate).join('')}</ul>` : '<p class="note">No defect on this feature has a similar title.</p>'}
    <div class="card-actions">
      <label class="proto-filter">Another key <input type="text" placeholder="BCIN-12345" pattern="[A-Z]+-[0-9]+"></label>
      <button type="button" class="bar-button">Not filed, but real</button>
      <button type="button" class="bar-button">Not real</button>
    </div>
  </article>`;

export const restepCard = ({ key, issue, run }) => `<article class="queue-card proto-new">
    <p class="eyebrow">Escape step check · ${esc(key)}</p>
    <h3>The run reported ${esc(key)} as ${esc(issue)} (${esc(run)}), but your answer says missed at plan.</h3>
    <p class="note">Shown only after you confirm the match. Changing it moves the escape from plan to filing: the run found it and nobody filed it.</p>
    <div class="card-actions"><button type="button" class="bar-button">Change to filing</button><button type="button" class="bar-button">Keep plan</button></div>
  </article>`;

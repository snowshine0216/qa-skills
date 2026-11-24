// "Why was MOSS's PR closed?" card parts (SPEC-feature-delivery §5.2 rule 4, §6, T5). Pure HTML: the PR as
// a GitHub link in the head, then the defect (Jira link, summary, resolution), its feature and the last
// reviewer comment. The five codes are the card's answer buttons and the free text its reason box.
import { esc } from '../format.js';
import { jiraLink } from './jira.js';

export const MOSS_CLOSE_KIND = 'moss-close';
const GITHUB_PR = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/pull\/\d+$/;

export const mossCloseTitle = (item) => (GITHUB_PR.test(item.pr?.url ?? '')
  ? `<a class="mono queue-pr" href="${esc(item.pr.url)}" target="_blank" rel="noopener noreferrer">${esc(item.pr.ref)}</a>`
  : `<span class="mono">${esc(item.pr?.ref ?? item.title)}</span>`);

const standing = (d) => (d.resolution ? `resolved ${d.resolution}` : `unresolved (${d.status ?? 'status unknown'})`);
const defectLine = (d) => `<p class="note queue-defect">${jiraLink(d.key)} ${esc([d.summary, standing(d), `feature ${d.featureKey ?? 'unknown'}`].filter(Boolean).join(' · '))}</p>`;

const commentLine = (c) => (c
  ? `<blockquote class="queue-comment"><span class="note">${esc(`${c.author} ${String(c.createdAt ?? '').slice(0, 10)}:`)}</span> ${esc(c.body)}</blockquote>`
  : '<blockquote class="queue-comment note">no reviewer comment</blockquote>');

export const mossCloseBody = (item) => `${defectLine(item.defect ?? {})}${commentLine(item.closeComment)}`;

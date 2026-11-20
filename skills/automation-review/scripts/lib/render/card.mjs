// One card (section.card#cN): header + badge, optional .pat (doubt / pending / rule note, then
// one per pattern note naming the card), kv rows, <pre> excerpt,
// the Manual verification block (steps.mjs) and planned .shots (shots.mjs). Pure; every value is escaped.
import { display, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { actionsRowHtml } from './actions.mjs'
import { badge, classColor } from './badge.mjs'
import { cardTitle, childLines } from './cards.mjs'
import { cardLink, esc, hostSet, link, proseHtml } from './escape.mjs'
import { passwordText } from './login.mjs'
import { cardPatterns } from './patterns.mjs'
import { renderShots } from './shots.mjs'
import { renderSteps } from './steps.mjs'

const kvRow = (label, html) => `<tr><th>${esc(label)}</th><td>${html}</td></tr>`

const caseHosts = (kase, profile) =>
  hostSet([kase.build.url, profile.spectre?.baseUrl, isResolved(kase.baseUrl) ? kase.baseUrl.value : null])

const jobRow = (card, hosts) => {
  const { url, consoleUrl, consoleTextUrl, number } = card.build
  return kvRow('Job / build', [
    link(url, `${card.job} #${number}`, hosts), link(consoleUrl, 'console', hosts), link(consoleTextUrl, 'consoleText', hosts),
  ].join(' · '))
}

const shortSha = (field) => (isResolved(field) ? String(field.value).slice(0, 12) : display(field))

const specRow = (kase) =>
  kvRow('Spec', `<code>${esc(display(kase.spec))}</code> · commit <code>${esc(shortSha(kase.testRepo.commit))}</code>`)

const idsRow = (card) =>
  kvRow('Test ID', card.jobLevel ? '—' : card.cases.map((c) => `<span class="id">${esc(c.tcId)}</span>`).join(''))

const otherUser = (label, field, user) =>
  isResolved(field) && !(isResolved(user) && user.value === field.value) ? [`${label} ${field.value}`] : []

// The password appears only here (SPEC-report-render "Login row").
const loginRow = (kase) => {
  const { user, password, ciUser, webServerUser } = kase.account
  const parts = [`<b>${esc(display(user))}</b> / ${esc(passwordText(password))}`,
    ...otherUser('CI user', ciUser, user).map(esc), ...otherUser('web-server user', webServerUser, user).map(esc)]
  return kvRow('Login', parts.join(' · '))
}

const childText = (line) => {
  const see = line.cardId ? ` → see card ${cardLink(line.cardId)}` : ''
  return `${esc(`${line.job} #${line.number} — ${line.state}`)}${see}`
}

const childrenRow = (lines) => (lines.length === 0 ? [] : [kvRow('Children', lines.map(childText).join('<br>'))])

const isRuleProse = (kase) => String(kase.prose?.authoredBy ?? '').startsWith('rule:')

// Pending: the pending note (with any rule prior). Decided: the doubt; else a rule's note
// (judge prose: steps and Actual in the Manual verification block, notes in the summary table;
// pattern notes naming the card follow as their own .pat, patterns.mjs).
const patOf = (card) => {
  if (!card.decided) return card.note
  const first = card.cases[0]
  return first.decision?.doubt ?? (isRuleProse(first) && card.note ? card.note : null)
}

const attemptLines = (kase) => kase.attempts.map((a) => `attempt ${a.n} — ${a.outcome}: ${a.message}`)

const excerptText = (kase) => [attemptLines(kase).join('\n'), kase.excerpt].filter((s) => s !== '').join('\n\n')

const shotsOf = (card, ctx, hosts) => (ctx.shots?.get(card.id) ?? []).map((entry) => renderShots(entry, hosts)).join('')

/**
 * @param {{ profile, children: object[], cards: object[], shots?: Map, patternNotes?: object[], runFolder?: string }} ctx
 *   runFolder = the run folder relative to the data root (the approve command in the Actions row)
 *   shots = shotPlan (cardId → entries); patternNotes = the synthesis notes (each naming card gets a .pat)
 */
export const renderCard = (card, ctx) => {
  const first = card.cases[0]
  const hosts = caseHosts(first, ctx.profile)
  const pat = patOf(card)
  return [
    `<section class="card" id="${esc(card.id)}" style="border-left-color:${classColor(card.class)}">`,
    `<div class="ch"><h3>${esc(cardTitle(card))}</h3>${badge(card.class, card.knownRef)}</div>${pat ? `<div class="pat">${proseHtml(pat)}</div>` : ''}${cardPatterns(card, ctx.patternNotes)}`,
    '<table class="kv">',
    jobRow(card, hosts),
    specRow(first),
    idsRow(card),
    loginRow(first),
    actionsRowHtml(card, ctx.runFolder),
    ...childrenRow(childLines(card, ctx.children, ctx.cards)),
    '</table>',
    `<pre>${esc(excerptText(first))}</pre>`,
    `${renderSteps(first, hosts)}${shotsOf(card, ctx, hosts)}`,
    '</section>',
  ].join('\n')
}

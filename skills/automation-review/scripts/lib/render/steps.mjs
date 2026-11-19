// The Manual verification block on every card (SPEC-report-render "Card"): environment kv
// (baseUrl, project, object, exact open URL, Library/server), "Steps (from spec)", "Actual:".
// Steps: judge prose when present, else the spec action list. Actual: judge prose, else the
// first attempt message. Unresolved values print `UNRESOLVED — …`. Pure; all escaped.
import { display, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { esc, link, proseHtml } from './escape.mjs'

const kvRow = (label, html) => `<tr><th>${esc(label)}</th><td>${html}</td></tr>`

/** `Name (GUID)`; one marker when both are unresolved for the same reason. */
export const nameGuid = ({ name, guid }) => {
  if (!isResolved(name) && !isResolved(guid) && name.unresolved === guid.unresolved) return display(name)
  return `${display(name)} (${display(guid)})`
}

const openUrlHtml = (field, hosts) => (isResolved(field) ? link(field.value, field.value, hosts) : esc(display(field)))

const serverText = ({ libraryVersion, iServerVersion }) => `Library ${display(libraryVersion)} / iServer ${display(iServerVersion)}`

const environment = (kase, hosts) => [
  '<table class="kv">',
  kvRow('baseUrl', esc(display(kase.baseUrl))),
  kvRow('project', esc(nameGuid(kase.project))),
  kvRow('object', esc(nameGuid(kase.object))),
  kvRow('exact open URL', openUrlHtml(kase.openUrl, hosts)),
  kvRow('Library/server', esc(serverText(kase.server))),
  '</table>',
].join('')

// Judge steps carry their own "1. " numbering; the <ol> numbers them.
const unnumbered = (step) => String(step).replace(/^\s*\d+\.\s+/, '')

const stepItems = (kase) => {
  const judged = kase.prose?.steps ?? []
  if (judged.length > 0) return judged.map(unnumbered)
  if (!isResolved(kase.actions)) return [display(kase.actions)]
  return kase.actions.value.length > 0 ? kase.actions.value : ['—']
}

const actualText = (kase) => {
  if (kase.prose?.actual) return kase.prose.actual
  return kase.attempts[0]?.message || display(kase.actual)
}

/** @param hosts the case's link allowlist (escape.mjs hostSet) */
export const renderSteps = (kase, hosts) => [
  '<div class="steps"><b>Manual verification — environment</b>\n',
  environment(kase, hosts),
  '\n<b>Steps (from spec)</b><ol>',
  stepItems(kase).map((s) => `<li>${esc(s)}</li>`).join(''),
  '</ol>\n',
  `<p><b>Actual:</b> ${proseHtml(actualText(kase))}</p></div>`,
].join('')

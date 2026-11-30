import { textBlock, actionOpenUrl } from '../adaptive-cards.mjs'
import { createMentionEntity, mentionText } from '../mentions.mjs'

// defect-verify V4.2: one card listing the passed defects left open for their QA owner (auto-close off).
// defects: [{ key, summary, owner: { displayName, email } | null, env, build }]. An owner is @mentioned
// only when an email is known (V4.4); otherwise it is named in text.

const browseUrl = (jiraBaseUrl, key) => `${jiraBaseUrl}/browse/${key}`

const ownerName = (owner) => owner?.displayName || 'owner unknown'

const ownerText = (owner) => (owner?.email ? mentionText(owner.email) : ownerName(owner))

const defectLine = (d, jiraBaseUrl) => {
  const summary = d.summary ? ` ${d.summary}` : ''
  return `[${d.key}](${browseUrl(jiraBaseUrl, d.key)})${summary} · owner ${ownerText(d.owner)} · env ${d.env ?? '-'} · build ${d.build ?? '-'}`
}

const openAction = (d, jiraBaseUrl) => ({
  type: 'ActionSet',
  actions: [actionOpenUrl(`Open ${d.key} in Jira`, browseUrl(jiraBaseUrl, d.key)).build()],
})

const mentionsOf = (defects) => {
  const byEmail = new Map(defects.filter((d) => d.owner?.email).map((d) => [d.owner.email, d.owner]))
  return [...byEmail.values()].map((o) => createMentionEntity(o.email, ownerName(o)))
}

// Pure: build the Teams "awaiting owner" card for defect-verify passes
export function buildVerifyAwaitingOwnerCard({ defects, jiraBaseUrl }) {
  const body = [
    textBlock('Defect verify: awaiting owner').bold().build(),
    textBlock(`${defects.length} defect(s) passed AI verification and await their owner to close them`).good().build(),
    ...defects.flatMap((d) => [textBlock(defectLine(d, jiraBaseUrl)).build(), openAction(d, jiraBaseUrl)]),
  ]
  return { body, actions: [], mentionEntities: mentionsOf(defects) }
}

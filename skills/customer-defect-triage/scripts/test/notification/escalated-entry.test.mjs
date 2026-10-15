import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import mentionDirectory from '../../../config/teams-mention-directory.json' with { type: 'json' }
import notificationPolicy from '../../../config/notification.json' with { type: 'json' }
import { buildAdaptiveCardPayload } from '../../../../../lib/teams/client.mjs'
import { notifyAttentionHour } from '../../lib/notification/attention-hour.mjs'

const NOW = '2026-10-15T00:00:00.000Z'
const JIRA = 'https://strategyagile.atlassian.net'
const LINK = 'Linked to Strategy Service case CS1088567. Case details are on this ticket\'s fields'
const SUPPORTSNOW = {
  accountId: '712020:c545fd1f-ab0a-436a-a3d7-166a8f45d54f',
  displayName: 'supportsnow',
  accountType: 'atlassian',
}
const HUMAN = { accountId: 'human-1', displayName: 'Xiaoning Cui', accountType: 'atlassian' }

const escalatedRow = () => ({
  issueKey: 'BCIN-10247',
  summary: 'Selected Dashboard Filters Are Not Applied to PDF/Excel Exports on iPad',
  inTriage: true,
  escalated: true,
  needsAttention: false,
  project: { key: 'BCIN', name: 'BI-Integrations CTC' },
  currentAssignee: { accountId: SUPPORTSNOW.accountId, displayName: 'supportsnow' },
  comments: [{ author: SUPPORTSNOW }],
  latestComment: { authorDisplayName: 'supportsnow', excerpt: LINK },
})

const storyRow = () => ({
  issueKey: 'BI-10',
  summary: 'Library filters responsive selector backend enhancement',
  issueType: 'Story',
  customerIssueKind: 'enhancement',
  inTriage: true,
  escalated: false,
  needsAttention: false,
  project: { key: 'BI', name: 'BI' },
  affectedCustomers: 'Merck Sharp & Dohme LLC',
  scopeAssessment: { verdict: 'in-scope', reason: 'Owning project BCIN' },
  comments: [],
  latestComment: null,
})

const projection = (rows) => ({ jiraBaseUrl: JIRA, rows, health: { status: 'ok' } })

const captureCard = () => {
  const posted = []
  return {
    posted,
    clients: {
      postAdaptiveCard: async (url, body, actions, mentions) => {
        posted.push({ url, body, actions, mentions, payload: buildAdaptiveCardPayload(body, actions, mentions) })
      },
    },
  }
}

const notify = (input) => notifyAttentionHour({
  now: NOW,
  mentionDirectory,
  mentionApproval: { decision: 'approved', version: mentionDirectory.version },
  env: { TEAMS_WEBHOOK_URL: 'https://example.webhook.office.com/test' },
  ...input,
})

const keysOf = (posted) => posted.map((card) => JSON.stringify(card.payload))

it('defaults includeEscalatedAndStories off', () => {
  expect(notificationPolicy.includeEscalatedAndStories).toBe(false)
})

it('queues no card for an escalated defect or a Story when the toggle is off', async () => {
  const { posted, clients } = captureCard()
  await notify({
    includeEscalatedAndStories: false,
    previousProjection: projection([]),
    nextProjection: projection([escalatedRow(), storyRow()]),
    clients,
  })
  expect(posted).toEqual([])
})

it('queues one card each for an escalated link-note defect and a Story when the toggle is on, then stays silent', async () => {
  const hoursRoot = await mkdtemp(join(tmpdir(), 'cdt-include-escalated-stories-'))
  await writeFile(join(hoursRoot, 'attention-notices.json'), JSON.stringify({ items: [] }))
  const rows = [escalatedRow(), storyRow()]
  const first = captureCard()
  await notify({
    hoursRoot,
    includeEscalatedAndStories: true,
    previousProjection: projection(rows),
    nextProjection: projection(rows),
    clients: first.clients,
  })
  expect(first.posted).toHaveLength(2)
  const blob = keysOf(first.posted).join('\n')
  expect(blob).toContain('BCIN-10247')
  expect(blob).toContain('BI-10')
  const second = captureCard()
  await notify({
    hoursRoot,
    includeEscalatedAndStories: true,
    previousProjection: projection(rows),
    nextProjection: projection(rows),
    clients: second.clients,
  })
  expect(second.posted).toEqual([])
})

it('still suppresses a human look-in and a missing previous hour when the toggle is on', async () => {
  const looked = captureCard()
  const human = {
    comments: [{ author: HUMAN }],
    latestComment: { authorDisplayName: 'Xiaoning Cui', excerpt: 'Already looked' },
  }
  await notify({
    includeEscalatedAndStories: true,
    previousProjection: projection([]),
    nextProjection: projection([{ ...escalatedRow(), ...human }, { ...storyRow(), ...human }]),
    clients: looked.clients,
  })
  expect(looked.posted).toEqual([])
  const missing = captureCard()
  const result = await notify({
    includeEscalatedAndStories: true,
    previousProjection: null,
    nextProjection: projection([escalatedRow(), storyRow()]),
    clients: missing.clients,
  })
  expect(missing.posted).toEqual([])
  expect(result.skipped).toBe('no_previous_projection')
})

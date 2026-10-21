import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { mentionDirectoryVersion } from '../../lib/notification/mention-directory.mjs'
import { harness, bundle } from '../biIntake/fixtures.mjs'

const cases = [
  ['BCVE', 'supportsnow', 'yaolli@microstrategy.com'],
  ['BCDA', 'unknown-service', 'yaolli@microstrategy.com'],
  ['BCFR', 'Qiong Wu', 'yaolli@microstrategy.com'],
  ['BCED', 'Mengyuan Guan', 'sxiong@microstrategy.com'],
  ['BCIN', null, 'sxiong@microstrategy.com'],
  ['BCSA', 'Irene', 'sxiong@microstrategy.com'],
]

const projectBundle = ([project, assignee]) => bundle(`${project}-1055`, {
  project: { key: project, name: project },
  components: [{ name: project }],
  assignee: assignee ? { accountId: `css-${project}`, displayName: assignee } : null,
})

it.each([['null', null], ['undefined', undefined]])(
  'routes every mapped-project Defect card through refresh and outbox with %s optional approval',
  async (_label, mentionApproval) => {
    const h = await harness(cases.map(projectBundle))
    const options = { ...h.options, mentionApproval }
    const result = await refreshHour(options)
    const attentionPath = join(h.outputDir, 'runtime/hours/attention-notices.json')
    const outbox = JSON.parse(await readFile(attentionPath, 'utf8'))
    const cards = h.posted.filter((payload) => cases.some(([project]) =>
      JSON.stringify(payload).includes(`${project}-1055`)))

    expect(result.notification.receipts.filter((receipt) => receipt.kind === 'delivery-receipt'))
      .toHaveLength(cases.length)
    expect(outbox.items.filter((item) => item.status === 'delivered')).toHaveLength(cases.length)
    expect(cards).toHaveLength(cases.length)
    for (const [project, , expectedEmail] of cases) {
      const card = cards.find((payload) => JSON.stringify(payload).includes(`${project}-1055`))
      const content = card.attachments[0].content
      const entities = content.msteams?.entities ?? []
      expect(entities.map((entity) => entity.mentioned.id)).toEqual([expectedEmail])
      expect(JSON.stringify(content)).toContain(`<at>${expectedEmail}</at>`)
    }
  },
)

it.each([
  ['missing directory', (options) => ({ ...options, mentionDirectory: null })],
  ['rejected approval', (options) => ({ ...options,
    mentionApproval: { decision: 'rejected', version: options.mentionDirectory.version } })],
  ['stale approval', (options) => ({ ...options,
    mentionApproval: { decision: 'approved', version: 'stale-version' } })],
  ['invalid directory', (options) => ({
    ...options,
    mentionDirectory: { ...options.mentionDirectory,
      entries: options.mentionDirectory.entries.filter((entry) => entry.displayName !== 'yaolli') },
  })],
  ['missing required lead identity', (options) => {
    const entries = options.mentionDirectory.entries.filter((entry) => entry.displayName !== 'yaolli')
    const version = mentionDirectoryVersion(entries)
    return {
      ...options,
      mentionDirectory: { ...options.mentionDirectory, entries, version },
      mentionApproval: { decision: 'approved', version },
    }
  }],
])('leaves a mapped Defect visibly incomplete and unsent with %s', async (_caseName, configure) => {
  const h = await harness([projectBundle(cases[0])])
  const result = await refreshHour(configure(h.options))
  const receipt = result.notification.receipts.find((entry) =>
    entry.reason === 'required_project_lead_unavailable')
  const outbox = JSON.parse(await readFile(join(h.outputDir,
    'runtime/hours/attention-notices.json'), 'utf8'))

  expect(receipt).toMatchObject({
    status: 'failed', reason: 'required_project_lead_unavailable', sent: false,
  })
  expect(JSON.stringify(receipt.payload)).toContain('Required project lead mention unavailable')
  if (_caseName === 'missing required lead identity') {
    expect(JSON.stringify(receipt.payload)).toContain('project_lead_missing_from_directory')
  }
  expect(h.posted).toEqual([])
  expect(outbox.items[0]).toMatchObject({
    status: 'failed', retry: { eligible: true },
    attempts: [{ reason: 'required_project_lead_unavailable' }],
  })
})

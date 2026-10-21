import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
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

it('routes every emitted mapped-project Defect attention card by project through refresh and persisted outbox', async () => {
  const h = await harness(cases.map(projectBundle))
  const result = await refreshHour(h.options)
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
    expect(entities.map((entity) => entity.mentioned.id)).toContain(expectedEmail)
    expect(JSON.stringify(content)).toContain(`<at>${expectedEmail}</at>`)
  }
})

it.each([
  ['missing directory', (options) => ({ ...options, mentionDirectory: null })],
  ['missing approval', (options) => ({ ...options, mentionApproval: null })],
  ['rejected approval', (options) => ({ ...options,
    mentionApproval: { decision: 'rejected', version: options.mentionDirectory.version } })],
  ['invalid directory', (options) => ({
    ...options,
    mentionDirectory: { ...options.mentionDirectory,
      entries: options.mentionDirectory.entries.filter((entry) => entry.displayName !== 'yaolli') },
  })],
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
  expect(h.posted).toEqual([])
  expect(outbox.items[0]).toMatchObject({
    status: 'failed', retry: { eligible: true },
    attempts: [{ reason: 'required_project_lead_unavailable' }],
  })
})

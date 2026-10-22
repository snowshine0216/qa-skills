import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import mentionDirectory from '../../../config/teams-mention-directory.json' with { type: 'json' }
import { buildAdaptiveCardPayload } from '../../../../../lib/teams/client.mjs'
import { attachLiveSourceProjects, notifyAttentionHour } from '../../../deploy/refresh-hour.mjs'
import { LIVE_SOURCE_PROJECTS } from '../../lib/source-scope.mjs'

const deployDir = join(dirname(fileURLToPath(import.meta.url)), '../../../deploy')
const source = ['refresh-hour.mjs', '../scripts/lib/deploy/refresh.mjs', '../scripts/lib/deploy/buildHour.mjs', '../scripts/lib/deploy/legacyHour.mjs']
  .map((path) => readFileSync(join(deployDir, path), 'utf8')).join('\n')

describe('refresh-hour live seven ingest', () => {
  it('ingests LIVE_SOURCE_PROJECTS instead of the sealed five', () => {
    expect(source).toContain('LIVE_SOURCE_PROJECTS')
    expect(source).toContain('projects: [...LIVE_SOURCE_PROJECTS]')
    expect(source).not.toContain('projects: [...EXACT_SOURCE_PROJECTS]')
  })

  it('injects the approved live roster into createDefaultIngest', () => {
    expect(source).toContain('rosterPolicy')
    expect(source).toContain('approveLiveEligibleRoster')
    expect(source).not.toContain('projects: [...EXACT_SOURCE_PROJECTS]')
  })

  it('marks hour inTriage from eligibility or escalation so summary cards count live rows', () => {
    const hourRowSource = readFileSync(join(deployDir, '../scripts/lib/deploy/hourRow.mjs'), 'utf8')
    expect(hourRowSource).toContain(
      'inTriage: ingested.eligible === true || ingested.membership?.escalated === true',
    )
    expect(hourRowSource).not.toContain('inTriage: ingested.membership?.inTriage === true')
  })

  it('imports skill modules relative to this worktree', () => {
    expect(source).toMatch(/from ['"]\.\.\/scripts\//)
    expect(source).toMatch(/from ['"](?:\.\.\/)+config\//)
    expect(source).not.toContain(
      '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage',
    )
  })

  it('reuses the latest hour when mid-hour ingest leaves captured empty', () => {
    expect(source).toContain('resolveHourProjection')
    expect(source).toContain('reused')
    expect(source).toContain('ingestCompleted')
  })

  it('carries summaryArchive from the latest hour instead of a pinned run', () => {
    expect(source).toContain('readLatestSummaryArchive')
    expect(source).toContain("join(outputDir, 'runtime/hours')")
    expect(source).not.toContain('run-2026-08-15T15')
    expect(source).not.toContain('PRIOR_PROJECTION')
  })

  it('stamps git HEAD from this file\'s repo, not the primary checkout path', () => {
    expect(source).toMatch(/import\.meta\.url/)
    expect(source).not.toMatch(
      /const WORKTREE = ['"]\/Users\/xuyin\/Documents\/Repository\/qa-skills['"]/,
    )
    expect(source).toContain(
      "const OUTPUT_DIR = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage'",
    )
  })

  it('stamps sourceProjects as the live seven without mutating the input', () => {
    const input = { runId: 'run-1', rows: [] }
    const stamped = attachLiveSourceProjects(input)
    expect(stamped.sourceProjects).toEqual([...LIVE_SOURCE_PROJECTS])
    expect(stamped.sourceProjects).toContain('BCSA')
    expect(stamped.sourceProjects).toContain('QAC')
    expect(stamped.sourceProjects).toHaveLength(7)
    expect(stamped).not.toBe(input)
    expect(stamped.sourceProjects).not.toBe(LIVE_SOURCE_PROJECTS)
    expect(input.sourceProjects).toBeUndefined()
    expect(input).toEqual({ runId: 'run-1', rows: [] })
    expect(stamped.runId).toBe('run-1')
    expect(stamped.rows).toBe(input.rows)
  })

  it('loads the previous hour projection before overwrite and notifies attention entries', () => {
    expect(source).toContain('notifyAttentionHour')
    expect(source).toContain('readPreviousHourProjection')
    expect(source).toContain("runtime/approvals/teams-mention-directory.json")
  })

  it('merges primary-checkout dotenv into notifyAttentionHour env', () => {
    expect(source).toContain('loadDotenv')
    expect(source).toContain('mergeConfig')
    expect(source).toMatch(/env:\s*mergeConfig\(process\.env,\s*loadDotenv\(\)\)/)
    expect(source).toContain('getJiraConfig()')
  })

  it('opts hourly ingest into combined fetch without wrapping fetchStaleIssues', () => {
    expect(source).toContain('fetchLiveCandidateUnion')
    expect(source).toContain('fetchLiveCandidateUnion(config, source, options, jiraReads), captured, receipt)')
    expect(source).not.toMatch(/fetchStaleIssues:\s*captureFetch/)
    expect(source).not.toContain('fetchStaleIssues')
  })
})

const mentionApproval = { decision: 'approved', version: mentionDirectory.version }
const NOW = '2026-08-27T03:00:00.000Z'
const JIRA = 'https://strategyagile.atlassian.net'

const attentionRow = (overrides = {}) => ({
  issueKey: 'BCFR-6150',
  summary: 'Library Applications crash on open',
  inTriage: true,
  unscheduled: true,
  needsAttention: true,
  currentAssignee: { accountId: 'css-1', displayName: 'Xiaoning Cui' },
  ...overrides,
})

const projection = (rows, overrides = {}) => ({
  jiraBaseUrl: JIRA,
  rows,
  health: { status: 'ok' },
  ...overrides,
})

const captureCard = () => {
  const posted = []
  return {
    posted,
    clients: {
      postAdaptiveCard: async (url, body, actions, mentions) => {
        posted.push({
          url, body, actions, mentions,
          payload: buildAdaptiveCardPayload(body, actions, mentions),
        })
      },
    },
  }
}

const notify = (input) => notifyAttentionHour({
  now: NOW,
  mentionDirectory,
  mentionApproval,
  env: { TEAMS_WEBHOOK_URL: 'https://example.webhook.office.com/test' },
  ...input,
})

describe('refresh-hour attention-entry delivery', () => {
  it('posts one Adaptive Card for a new Attention row vs the previous hour', async () => {
    const { posted, clients } = captureCard()
    const result = await notify({
      previousProjection: projection([attentionRow({ needsAttention: false })]),
      nextProjection: projection([attentionRow()]),
      clients,
    })
    expect(posted).toHaveLength(1)
    expect(result.receipts).toHaveLength(1)
    expect(result.receipts[0].sent).toBe(true)
    expect(JSON.stringify(posted[0].payload.attachments[0].content.msteams.entities))
      .toContain('yaolli@microstrategy.com')
    expect(posted[0].actions).toEqual([])
  })

  it('does not send while a ticket stays in Attention', async () => {
    const { posted, clients } = captureCard()
    await notify({
      previousProjection: projection([attentionRow()]),
      nextProjection: projection([attentionRow()]),
      clients,
    })
    expect(posted).toEqual([])
  })

  it('is silent on cutover when there is no previous projection', async () => {
    const { posted, clients } = captureCard()
    const result = await notify({
      previousProjection: null,
      nextProjection: projection([attentionRow()]),
      clients,
    })
    expect(posted).toEqual([])
    expect(result.skipped).toBe('no_previous_projection')
  })

  it('reads the previous hour from a temp hours root', async () => {
    const hoursRoot = await mkdtemp(join(tmpdir(), 'cdt-attention-hour-'))
    await mkdir(join(hoursRoot, 'run-2026-08-27T02'), { recursive: true })
    await writeFile(
      join(hoursRoot, 'run-2026-08-27T02', 'projection.json'),
      `${JSON.stringify(projection([attentionRow({ needsAttention: false })]))}\n`,
    )
    const { posted, clients } = captureCard()
    await notify({
      hoursRoot,
      nextProjection: projection([attentionRow()]),
      clients,
    })
    expect(posted).toHaveLength(1)
    expect(JSON.stringify(posted[0].payload)).toContain('yaolli@microstrategy.com')
  })

  it('withholds a mapped Defect card when its required lead is absent', async () => {
    const { posted, clients } = captureCard()
    const entries = mentionDirectory.entries.filter((entry) => entry.displayName !== 'yaolli')
    const result = await notify({
      previousProjection: projection([attentionRow({ needsAttention: false })]),
      nextProjection: projection([attentionRow()]),
      clients,
      mentionDirectory: { ...mentionDirectory, entries },
      mentionApproval: { decision: 'approved', version: mentionDirectory.version },
    })
    expect(result.receipts[0]).toMatchObject({
      status: 'failed', reason: 'required_project_lead_unavailable', sent: false,
    })
    expect(JSON.stringify(result.receipts[0].payload))
      .toContain('Required project lead mention unavailable')
    expect(posted).toEqual([])
  })
})


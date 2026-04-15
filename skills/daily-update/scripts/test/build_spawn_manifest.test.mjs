import { describe, it, expect } from 'vitest'
import { buildManifest, buildTaskPrompt } from '../lib/build_spawn_manifest.mjs'

const SAMPLE_CONTEXT = {
  run_date: '2026-04-10',
  built_at: '2026-04-10T08:00:00Z',
  sources: {
    jira: {
      issues: [
        { key: 'QA-1', summary: 'Fix flaky test', status: 'Done', type: 'Bug', priority: 'High', url: 'https://jira.example.com/browse/QA-1' },
      ],
      count: 1,
    },
    confluence: { pages: [], count: 0 },
    github: {
      activity: [
        {
          repo: 'mstr-kiai/qa-skills',
          commits: [{ sha: 'abc1234', message: 'fix: remove flaky assertion', url: 'https://github.com/mstr-kiai/qa-skills/commit/abc1234', date: '2026-04-10T07:00:00Z' }],
          pull_requests: [],
          reviews: [],
          comments: [],
        },
      ],
    },
  },
  stats: {
    jira_issues_touched: 1,
    confluence_pages_edited: 0,
    github_commits: 1,
    github_prs: 0,
  },
}

describe('buildTaskPrompt', () => {
  it('embeds run_date in prompt', () => {
    const prompt = buildTaskPrompt(SAMPLE_CONTEXT, null)
    expect(prompt).toContain('2026-04-10')
  })

  it('embeds stats in prompt', () => {
    const prompt = buildTaskPrompt(SAMPLE_CONTEXT, null)
    expect(prompt).toContain('jira_issues_touched')
    expect(prompt).toContain('"github_commits": 1')
  })

  it('embeds full context JSON', () => {
    const prompt = buildTaskPrompt(SAMPLE_CONTEXT, null)
    expect(prompt).toContain('QA-1')
    expect(prompt).toContain('mstr-kiai/qa-skills')
  })

  it('includes user materials section when provided', () => {
    const prompt = buildTaskPrompt(SAMPLE_CONTEXT, 'Meeting notes: discussed roadmap')
    expect(prompt).toContain('Meeting notes: discussed roadmap')
  })

  it('says "None provided" when no materials', () => {
    const prompt = buildTaskPrompt(SAMPLE_CONTEXT, null)
    expect(prompt).toContain('None provided')
  })

  it('says "None provided" when materials is empty string', () => {
    const prompt = buildTaskPrompt(SAMPLE_CONTEXT, '')
    expect(prompt).toContain('None provided')
  })

  it('instructs writer to use PR body_preview for summaries', () => {
    const prompt = buildTaskPrompt(SAMPLE_CONTEXT, null)
    expect(prompt).toContain('body_preview')
  })
})

describe('buildManifest', () => {
  const OUTPUT_FILE = '/tmp/daily-update/2026-04-10/daily-update.md'

  it('returns an object with a requests array', () => {
    const manifest = buildManifest(SAMPLE_CONTEXT, null, OUTPUT_FILE)
    expect(Array.isArray(manifest.requests)).toBe(true)
    expect(manifest.requests).toHaveLength(1)
  })

  it('uses daily-update-writer agentName', () => {
    const manifest = buildManifest(SAMPLE_CONTEXT, null, OUTPUT_FILE)
    expect(manifest.requests[0].openclaw.agentName).toBe('daily-update-writer')
  })

  it('sets output_file to the provided path', () => {
    const manifest = buildManifest(SAMPLE_CONTEXT, null, OUTPUT_FILE)
    expect(manifest.requests[0].openclaw.args.output_file).toBe(OUTPUT_FILE)
  })

  it('sets label to daily-update-<date>', () => {
    const manifest = buildManifest(SAMPLE_CONTEXT, null, OUTPUT_FILE)
    expect(manifest.requests[0].openclaw.args.label).toBe('daily-update-2026-04-10')
  })

  it('embeds task prompt in args.task', () => {
    const manifest = buildManifest(SAMPLE_CONTEXT, null, OUTPUT_FILE)
    expect(manifest.requests[0].openclaw.args.task).toContain('2026-04-10')
  })

  it('passes materials text through to task prompt', () => {
    const manifest = buildManifest(SAMPLE_CONTEXT, 'Important meeting happened', OUTPUT_FILE)
    expect(manifest.requests[0].openclaw.args.task).toContain('Important meeting happened')
  })
})

// Check 3.5: reuse against a Jira issue updated after the snapshot emits
// `evidence_reuse_stale` naming both dates.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { freshnessArtifactName } from '../../lib/evidence/evidenceReuseContract.mjs'
import {
  EVIDENCE_STALE_STEP,
  classifyReuseFreshness,
  extractFetchedDate,
} from '../../lib/evidence/evidenceStaleness.mjs'
import {
  checkReuseFreshness,
  fetchConfluenceUpdatedAt,
  fetchJiraUpdatedAt,
} from '../../lib/evidence/evidenceFreshness.mjs'

const FEATURE = 'BCIN-8194'

// The real 2026-07-28 artifact's provenance line, verbatim in shape.
const JIRA_ARTIFACT = `# Jira Issue: ${FEATURE}

Fetched via \`skills/jira-cli\` (REST \`/rest/api/3/issue/${FEATURE}\`) on 2026-07-17.
Source of record: https://strategyagile.atlassian.net/browse/${FEATURE}

## Fields

| field | value |
| --- | --- |
| created | 2026-05-02 |
| updated | 2026-07-15 |
`

const CREDENTIALS = {
  jira: { baseUrl: 'https://jira.example', email: 'a@b.c', apiToken: 't' },
  confluence: { baseUrl: 'https://wiki.example/wiki', email: 'a@b.c', apiToken: 't' },
}

const okJson = (body) => ({ ok: true, status: 200, json: async () => body })

describe('extractFetchedDate — the artifact states its own provenance', () => {
  it('reads the fetch date from the provenance line', () => {
    expect(extractFetchedDate(JIRA_ARTIFACT)).toBe('2026-07-17')
  })

  it('does not pick up the issue\'s own created/updated dates from the fields table', () => {
    expect(extractFetchedDate(JIRA_ARTIFACT)).not.toBe('2026-07-15')
    expect(extractFetchedDate(JIRA_ARTIFACT)).not.toBe('2026-05-02')
  })

  it('returns null when no provenance line is present', () => {
    expect(extractFetchedDate('# Jira Issue\n\nNo provenance here.\n')).toBeNull()
    expect(extractFetchedDate('')).toBeNull()
    expect(extractFetchedDate(undefined)).toBeNull()
  })

  it('falls back to a date on any line that says fetched', () => {
    expect(extractFetchedDate('# X\n\nFetched 2026-01-02 from somewhere.\n')).toBe('2026-01-02')
  })
})

describe('classifyReuseFreshness — the verdict', () => {
  it('reports stale and names the family and both dates', () => {
    const verdict = classifyReuseFreshness({
      family: 'jira',
      artifact: `jira_issue_${FEATURE}.md`,
      fetchedAt: '2026-07-17',
      sourceUpdatedAt: '2026-07-28T09:00:00.000+0000',
    })
    expect(verdict.status).toBe('stale')
    expect(verdict.reason).toContain('jira')
    expect(verdict.reason).toContain('2026-07-17')
    expect(verdict.reason).toContain('2026-07-28')
  })

  it('reports the delta in days', () => {
    const verdict = classifyReuseFreshness({
      family: 'jira', fetchedAt: '2026-07-17T00:00:00Z', sourceUpdatedAt: '2026-07-28T00:00:00Z',
    })
    expect(verdict.deltaDays).toBe(11)
    expect(verdict.reason).toContain('11 day(s) of drift')
  })

  it('reports fresh when the source has not moved since the fetch', () => {
    expect(classifyReuseFreshness({
      family: 'jira', fetchedAt: '2026-07-17', sourceUpdatedAt: '2026-07-15T00:00:00Z',
    }).status).toBe('fresh')
  })

  it('distinguishes unknown from fresh when the artifact has no fetch date', () => {
    const verdict = classifyReuseFreshness({ family: 'jira', fetchedAt: null, sourceUpdatedAt: '2026-07-28' })
    expect(verdict.status).toBe('unknown')
    expect(verdict.reason).toMatch(/states no fetch date/)
  })

  it('distinguishes unknown from fresh when the live timestamp could not be read', () => {
    const verdict = classifyReuseFreshness({ family: 'confluence', fetchedAt: '2026-07-17', sourceUpdatedAt: null })
    expect(verdict.status).toBe('unknown')
    expect(verdict.reason).toMatch(/confluence version\.when/)
  })

  it('is pure', () => {
    const args = { family: 'jira', fetchedAt: '2026-07-17', sourceUpdatedAt: '2026-07-28' }
    expect(classifyReuseFreshness(args)).toEqual(classifyReuseFreshness(args))
  })
})

describe('freshnessArtifactName', () => {
  it('names the family\'s first required artifact, which carries the provenance', () => {
    expect(freshnessArtifactName('jira', FEATURE)).toBe(`jira_issue_${FEATURE}.md`)
    expect(freshnessArtifactName('confluence', FEATURE)).toBe(`confluence_design_${FEATURE}.md`)
    expect(freshnessArtifactName('figma', FEATURE)).toBe(`figma_metadata_${FEATURE}.md`)
  })

  it('returns null for a family with no reuse contract', () => {
    expect(freshnessArtifactName('github', FEATURE)).toBeNull()
  })
})

describe('the live fetchers', () => {
  it('reads fields.updated from the Jira API', async () => {
    const fetchImpl = vi.fn(async () => okJson({ fields: { updated: '2026-07-28T09:00:00.000+0000' } }))
    await expect(fetchJiraUpdatedAt(FEATURE, CREDENTIALS.jira, fetchImpl))
      .resolves.toBe('2026-07-28T09:00:00.000+0000')
    expect(fetchImpl.mock.calls[0][0]).toContain('fields=updated')
  })

  it('reads version.when from the Confluence v2 API', async () => {
    const fetchImpl = vi.fn(async () => okJson({ version: { when: '2026-07-20T11:00:00.000Z' } }))
    const url = 'https://wiki.example/wiki/spaces/ENG/pages/12345/Design'
    await expect(fetchConfluenceUpdatedAt(url, CREDENTIALS.confluence, fetchImpl))
      .resolves.toBe('2026-07-20T11:00:00.000Z')
    expect(fetchImpl.mock.calls[0][0]).toContain('/api/v2/pages/12345')
  })

  it('returns null rather than throwing on an HTTP error', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) }))
    await expect(fetchJiraUpdatedAt(FEATURE, CREDENTIALS.jira, fetchImpl)).resolves.toBeNull()
  })

  it('returns null rather than throwing when the fetch itself throws', async () => {
    const fetchImpl = vi.fn(async () => { throw new Error('offline') })
    await expect(fetchJiraUpdatedAt(FEATURE, CREDENTIALS.jira, fetchImpl)).resolves.toBeNull()
  })

  it('never calls the network without credentials', async () => {
    const fetchImpl = vi.fn()
    await expect(fetchJiraUpdatedAt(FEATURE, {}, fetchImpl)).resolves.toBeNull()
    await expect(fetchConfluenceUpdatedAt('https://wiki.example/wiki/spaces/E/pages/1/x', {}, fetchImpl)).resolves.toBeNull()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns null for a tinyui confluence url with no resolvable page id', async () => {
    const fetchImpl = vi.fn()
    await expect(fetchConfluenceUpdatedAt('https://wiki.example/wiki/x/abc', CREDENTIALS.confluence, fetchImpl))
      .resolves.toBeNull()
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('checkReuseFreshness — the recorded step', () => {
  let runDir

  const steps = () => {
    try {
      return readFileSync(join(runDir, 'trace.jsonl'), 'utf8')
        .split('\n').filter(Boolean).map((line) => JSON.parse(line))
        .filter((record) => record.kind === 'step')
    } catch {
      return []
    }
  }

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-fresh-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE}.md`), JIRA_ARTIFACT, 'utf8')
  })

  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  const staleFetch = async () => okJson({ fields: { updated: '2026-07-28T09:00:00.000+0000' } })
  const freshFetch = async () => okJson({ fields: { updated: '2026-07-15T09:00:00.000+0000' } })

  it('check 3.5 — records a failed evidence_reuse_stale step naming both dates', async () => {
    const verdicts = await checkReuseFreshness({
      featureId: FEATURE, runDir, families: ['jira'], credentials: CREDENTIALS, fetchImpl: staleFetch,
    })
    expect(verdicts[0].status).toBe('stale')

    const [step] = steps()
    expect(step.name).toBe(EVIDENCE_STALE_STEP)
    expect(step.status).toBe('failed')
    expect(step.reason).toContain('2026-07-17')
    expect(step.reason).toContain('2026-07-28')
    expect(step.reason).toContain('jira')
  })

  it('records nothing when the evidence is still current', async () => {
    const verdicts = await checkReuseFreshness({
      featureId: FEATURE, runDir, families: ['jira'], credentials: CREDENTIALS, fetchImpl: freshFetch,
    })
    expect(verdicts[0].status).toBe('fresh')
    expect(steps()).toEqual([])
  })

  it('records unknown as skipped, not failed — we could not tell is not an error', async () => {
    const verdicts = await checkReuseFreshness({
      featureId: FEATURE,
      runDir,
      families: ['jira'],
      credentials: CREDENTIALS,
      fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }),
    })
    expect(verdicts[0].status).toBe('unknown')
    expect(steps()[0].status).toBe('skipped')
  })

  it('--allow-stale-evidence silences the alarm but still measures', async () => {
    const verdicts = await checkReuseFreshness({
      featureId: FEATURE,
      runDir,
      families: ['jira'],
      allowStale: true,
      credentials: CREDENTIALS,
      fetchImpl: staleFetch,
    })
    expect(verdicts[0].status).toBe('stale')
    expect(steps()).toEqual([])
  })

  it('never throws, and never blocks, when the artifact is missing entirely', async () => {
    const bare = mkdtempSync(join(tmpdir(), 'qpo-fresh-bare-'))
    await expect(checkReuseFreshness({
      featureId: FEATURE, runDir: bare, families: ['jira'], credentials: CREDENTIALS, fetchImpl: staleFetch,
    })).resolves.toHaveLength(1)
    rmSync(bare, { recursive: true, force: true })
  })

  it('reports figma unknown rather than silently fresh — it has no version endpoint', async () => {
    writeFileSync(join(runDir, 'context', `figma_metadata_${FEATURE}.md`), 'Fetched on 2026-07-17.\n', 'utf8')
    const verdicts = await checkReuseFreshness({
      featureId: FEATURE, runDir, families: ['figma'], credentials: CREDENTIALS, fetchImpl: staleFetch,
    })
    expect(verdicts[0].status).toBe('unknown')
  })

  it('judges each carried-forward family independently', async () => {
    writeFileSync(join(runDir, 'context', `confluence_design_${FEATURE}.md`), 'Fetched on 2026-07-17.\n', 'utf8')
    const verdicts = await checkReuseFreshness({
      featureId: FEATURE,
      runDir,
      families: ['jira', 'confluence'],
      task: { seed_confluence_url: 'https://wiki.example/wiki/spaces/E/pages/1/x' },
      credentials: CREDENTIALS,
      fetchImpl: async (url) => (String(url).includes('/api/v2/pages/')
        ? okJson({ version: { when: '2026-07-16T00:00:00Z' } })
        : okJson({ fields: { updated: '2026-07-28T00:00:00Z' } })),
    })
    expect(verdicts.map((row) => [row.family, row.status]))
      .toEqual([['jira', 'stale'], ['confluence', 'fresh']])
  })

  it('does nothing at all when no family was carried forward', async () => {
    await expect(checkReuseFreshness({ featureId: FEATURE, runDir, families: [] })).resolves.toEqual([])
    expect(steps()).toEqual([])
  })
})

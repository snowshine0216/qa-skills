import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildTreeJql,
  fetchTreeMembers,
  resolveBacktestExclusions,
  writeBacktestCutoffArtifact,
} from '../../lib/evidence/backtestCutoffIO.mjs'

const CONFIG = { baseUrl: 'https://jira.example.com', email: 'qa@example.com', token: 't0ken' }

// The live BCIN-8194 tree as the Jira search API returns it, captured
// 2026-07-31. Shapes, field names and ordering are the real ones.
const ISSUE = (key, type, created) => ({ key, fields: { issuetype: { name: type }, created } })
const LIVE_TREE = [
  ISSUE('DOC-832', 'Story', '2026-07-21T17:39:24.846-0400'),
  ISSUE('BCIN-9165', 'Defect', '2026-07-21T01:38:45.733-0400'),
  ISSUE('BCIN-9138', 'Defect', '2026-07-20T01:39:23.778-0400'),
  ISSUE('BCIN-9107', 'Story', '2026-07-15T05:24:36.322-0400'),
  ISSUE('BCIN-8194', 'Feature', '2026-05-07T05:50:08.986-0400'),
  ISSUE('BCIN-7815', 'Story', '2026-03-25T10:29:32.682-0400'),
  ISSUE('BCDS-3814', 'Story', '2026-07-03T05:18:09.527-0400'),
  ISSUE('BCDA-10608', 'Story', '2026-07-13T04:44:37.347-0400'),
]

const okFetch = (issues, extra = {}) => async (url) => ({
  ok: true,
  status: 200,
  url,
  json: async () => ({ issues, isLast: true, ...extra }),
})

describe('buildTreeJql', () => {
  it('reaches the tree through BOTH the parent field and linkedIssues', () => {
    const jql = buildTreeJql('BCIN-8194')
    // The parent clause is the one that matters: BCIN-9138 and BCIN-9165 are
    // attached through the parent field, and linkedIssues(BCIN-8194) returns
    // only DOC-832. A query built on linkedIssues alone would miss both
    // defects — the exact mistake the relation-based design made.
    expect(jql).toContain('parent = BCIN-8194')
    expect(jql).toContain('issue in linkedIssues(BCIN-8194)')
    expect(jql).toContain('key = BCIN-8194')
  })

  it('folds in keys already known from the artifact so nothing is left unclassified', () => {
    expect(buildTreeJql('BCIN-8194', ['DE-44120', 'PRD-208'])).toContain('key in (DE-44120,PRD-208)')
  })

  it('rejects a key that is not a Jira key rather than interpolating it into JQL', () => {
    expect(() => buildTreeJql('BCIN-8194 OR key = SECRET-1')).toThrow(/issue key/i)
    expect(buildTreeJql('BCIN-8194', ['not a key', 'DE-1'])).toContain('key in (DE-1)')
  })
})

describe('fetchTreeMembers', () => {
  it('returns timestamped/provenanced mutable evidence rows and detects truncated comments', async () => {
    const issue = {
      key: 'BCIN-8194',
      fields: {
        issuetype: { name: 'Feature' },
        created: '2026-05-07T05:50:08Z',
        updated: '2026-07-27T08:00:00Z',
        description: { type: 'doc', content: [{ type: 'paragraph' }] },
        comment: {
          total: 2,
          comments: [{ id: '100', created: '2026-07-18T12:00:00Z', body: { type: 'doc' } }],
        },
      },
    }
    const { evidenceRows, failures } = await fetchTreeMembers({
      featureId: 'BCIN-8194', config: CONFIG, fetchImpl: okFetch([issue]),
    })

    expect(evidenceRows).toEqual([
      expect.objectContaining({
        evidence_id: 'BCIN-8194:description', evidence_kind: 'description_revision',
        observed_at: '2026-07-27T08:00:00Z',
        provenance: expect.objectContaining({ source: 'jira_issue_updated', source_key: 'BCIN-8194' }),
      }),
      expect.objectContaining({
        evidence_id: 'BCIN-8194:comment:100', evidence_kind: 'jira_comment',
        observed_at: '2026-07-18T12:00:00Z',
        provenance: expect.objectContaining({ source: 'jira_comment', source_key_created: '2026-05-07T05:50:08Z' }),
      }),
    ])
    expect(failures).toEqual([
      expect.objectContaining({ reason: expect.stringMatching(/comment stream truncated.*BCIN-8194/i) }),
    ])
  })

  it('returns one member per issue, with its type and created date', async () => {
    const { members, failures } = await fetchTreeMembers({
      featureId: 'BCIN-8194',
      config: CONFIG,
      fetchImpl: okFetch(LIVE_TREE),
    })
    expect(failures).toEqual([])
    expect(members).toHaveLength(8)
    expect(members.find((m) => m.key === 'BCIN-9138')).toEqual({
      key: 'BCIN-9138',
      type: 'Defect',
      created: '2026-07-20T01:39:23.778-0400',
    })
  })

  it('sends basic auth and requests key plus mutable evidence fields', async () => {
    const seen = []
    const spyFetch = async (url, options) => {
      seen.push({ url, options })
      return { ok: true, status: 200, json: async () => ({ issues: [], isLast: true }) }
    }
    await fetchTreeMembers({ featureId: 'BCIN-8194', config: CONFIG, fetchImpl: spyFetch })
    expect(seen[0].url).toContain('fields=created%2Cupdated%2Cissuetype%2Cdescription%2Ccomment')
    expect(seen[0].options.headers.Authorization)
      .toBe(`Basic ${Buffer.from('qa@example.com:t0ken').toString('base64')}`)
  })

  it('reports an HTTP failure instead of returning an empty tree that reads as "nothing to exclude"', async () => {
    const { members, failures } = await fetchTreeMembers({
      featureId: 'BCIN-8194',
      config: CONFIG,
      fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }),
    })
    expect(members).toEqual([])
    expect(failures[0].reason).toMatch(/HTTP 401/)
  })

  it('reports a thrown fetch rather than propagating it', async () => {
    const { failures } = await fetchTreeMembers({
      featureId: 'BCIN-8194',
      config: CONFIG,
      fetchImpl: async () => { throw new TypeError('network down') },
    })
    expect(failures[0].reason).toMatch(/TypeError: network down/)
  })

  it('reports truncation when Jira cursor pagination does not provide a next page token', async () => {
    const { failures } = await fetchTreeMembers({
      featureId: 'BCIN-8194',
      config: CONFIG,
      fetchImpl: okFetch(LIVE_TREE, { isLast: false }),
    })
    expect(failures[0].reason).toMatch(/nextPageToken|truncat/i)
  })

  it('names the missing credential instead of failing anonymously', async () => {
    const { failures } = await fetchTreeMembers({
      featureId: 'BCIN-8194',
      config: { baseUrl: 'https://jira.example.com' },
      fetchImpl: okFetch(LIVE_TREE),
    })
    expect(failures[0].reason).toMatch(/email/)
    expect(failures[0].reason).toMatch(/token/)
  })
})

describe('resolveBacktestExclusions — end to end against the live tree shape', () => {
  it('is a no-op returning status off when neither switch is stamped', async () => {
    let called = false
    const result = await resolveBacktestExclusions({
      featureId: 'BCIN-8194',
      task: {},
      config: CONFIG,
      fetchImpl: async () => { called = true; return okFetch(LIVE_TREE)() },
    })
    expect(result.status).toBe('off')
    expect(result.excludedKeys).toEqual([])
    // The default path must not even reach for the network.
    expect(called).toBe(false)
  })

  it('excludes exactly BCIN-9138, BCIN-9165 and DOC-832 under --as-of 2026-07-19', async () => {
    const result = await resolveBacktestExclusions({
      featureId: 'BCIN-8194',
      task: { backtest: { as_of: '2026-07-19', exclude_defects: false } },
      config: CONFIG,
      fetchImpl: okFetch(LIVE_TREE),
    })
    expect(result.status).toBe('ok')
    expect(result.excludedKeys).toEqual(['BCIN-9138', 'BCIN-9165', 'DOC-832'])
    expect(result.includedKeys).toEqual(
      expect.arrayContaining(['BCIN-8194', 'BCIN-7815', 'BCDS-3814', 'BCDA-10608', 'BCIN-9107'])
    )
  })

  it('degrades to status failed — never to a silent clean run — when the tree cannot be fetched', async () => {
    const result = await resolveBacktestExclusions({
      featureId: 'BCIN-8194',
      task: { backtest: { as_of: '2026-07-19' } },
      config: CONFIG,
      fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }),
    })
    expect(result.status).toBe('failed')
    expect(result.excludedKeys).toEqual([])
    expect(result.failures[0].reason).toMatch(/HTTP 500/)
  })
})

describe('writeBacktestCutoffArtifact', () => {
  it('writes both the JSON ledger and the markdown table into context/', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'backtest-cutoff-'))
    const result = await resolveBacktestExclusions({
      featureId: 'BCIN-8194',
      task: { backtest: { as_of: '2026-07-19', exclude_defects: false } },
      config: CONFIG,
      fetchImpl: okFetch(LIVE_TREE),
    })
    const written = await writeBacktestCutoffArtifact({ featureId: 'BCIN-8194', runDir, result })
    expect(written).toHaveLength(2)

    const ledger = JSON.parse(readFileSync(join(runDir, 'context', 'backtest_cutoff_BCIN-8194.json'), 'utf8'))
    expect(ledger.as_of).toBe('2026-07-19')
    expect(ledger.excluded_keys).toEqual(['BCIN-9138', 'BCIN-9165', 'DOC-832'])
    expect(ledger.rows).toHaveLength(8)

    const md = readFileSync(join(runDir, 'context', 'backtest_cutoff_BCIN-8194.md'), 'utf8')
    expect(md).toContain('| BCIN-9138 | Defect | 2026-07-20 | excluded |')
    expect(md).toContain('| BCIN-7815 | Story | 2026-03-25 | included |')
  })

  it('writes nothing on a normal run', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'backtest-cutoff-'))
    const result = await resolveBacktestExclusions({ featureId: 'BCIN-8194', task: {}, config: CONFIG })
    expect(await writeBacktestCutoffArtifact({ featureId: 'BCIN-8194', runDir, result })).toEqual([])
  })
})

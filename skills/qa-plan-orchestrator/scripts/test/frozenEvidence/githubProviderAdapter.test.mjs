import { describe, expect, it } from 'vitest'
import { captureGithubProviderEnvelope } from '../../lib/frozenEvidence/capture/githubProviderAdapter.mjs'
import { renderGithubEligibleCapture } from '../../lib/frozenEvidence/capture/githubEligibleCapture.mjs'

const sourceContract = Object.freeze({ as_of: '2026-08-10T00:00:00.000Z', jira: { root_key: 'BCVE-6124' } })
const coordinates = Object.freeze({ case_id: 'BCVE-6124', lane: 'cutoff_clean', family: 'github_eligible_capture' })
const jiraCatalog = Object.freeze({
  schema_version: 1,
  family: 'jira_catalog',
  coordinates: { case_id: 'BCVE-6124', lane: 'cutoff_clean', family: 'jira_catalog' },
  provider: { issues: [{ key: 'BCVE-9001', comments: [{ body: 'Review https://github.com/example/product/pull/11 before release.' }] }], source_partition: { as_of: sourceContract.as_of, rows: [
    { key: 'BCVE-6124', type: 'Feature', excluded: false },
    { key: 'BCVE-7001', type: 'Story', excluded: false },
    { key: 'BCVE-9001', type: 'Defect', excluded: false },
    { key: 'BCVE-9999', type: 'Task', excluded: true },
  ], included_keys: ['BCVE-6124', 'BCVE-7001', 'BCVE-9001'], excluded_keys: ['BCVE-9999'], unresolved_keys: [] } },
})

const calls = []
const runGh = async args => {
  calls.push(args)
  const searched = args[2]?.match(/BCVE-\d+/)?.[0]
  if (args[0] === 'search') return JSON.stringify(searched === 'BCVE-6124'
    ? [{ number: 10, title: 'BCVE-6124: map integration', url: 'https://github.com/example/product/pull/10', repository: { nameWithOwner: 'example/product' } }, { number: 11, title: 'BCVE-6124: regression recovery', url: 'https://github.com/example/product/pull/11', repository: { nameWithOwner: 'example/product' } }]
    : [{ number: 10, title: 'BCVE-7001: map integration', url: 'https://github.com/example/product/pull/10', repository: { nameWithOwner: 'example/product' } }])
  if (args[0] === 'pr' && args[1] === 'view') return JSON.stringify({
    number: Number(args[2]), url: `https://github.com/example/product/pull/${args[2]}`, title: `${args[2] === '11' ? 'BCVE-6124: regression recovery' : 'BCVE-6124: map integration'}`, body: '', headRefName: 'feature/BCVE-6124', baseRefName: 'main',
    state: 'MERGED', mergedAt: '2026-08-09T00:00:00.000Z', commits: [{ oid: String(args[2]).padStart(40, '0'), messageHeadline: 'BCVE-6124 implementation', messageBody: '' }],
  })
  if (args[0] === 'pr' && args[1] === 'diff') return 'diff --git a/map.js b/map.js\n+added complete diff\n'
  throw new Error(`unexpected gh command: ${args.join(' ')}`)
}

describe('GitHub frozen-evidence provider adapter', () => {
  it('derives exact searchable keys from the attested Jira cutoff partition and captures complete merged diffs', async () => {
    calls.splice(0)
    const envelope = await captureGithubProviderEnvelope({ sourceContract, coordinates, jiraCatalog, runGh, now: () => '2026-08-10T01:00:00.000Z' })

    expect(envelope.payload.eligible_issue_keys).toEqual(['BCVE-6124', 'BCVE-7001'])
    expect(envelope.payload.search_ledger.map(row => [row.issue_key, row.status, row.matches])).toEqual([
      ['BCVE-6124', 'matched', ['example/product#10', 'example/product#11']],
      ['BCVE-7001', 'matched', ['example/product#10']],
    ])
    expect(envelope.payload.search_ledger.map(row => row.query)).toEqual([
      { surface: 'pull_request_title', value: 'BCVE-6124' },
      { surface: 'pull_request_title', value: 'BCVE-7001' },
    ])
    expect(envelope.payload.included_ledger).toEqual([expect.objectContaining({
      id: 'example/product#10', pr_number: 10, issue_key: 'BCVE-6124', diff_sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      metadata: expect.objectContaining({ repository: 'example/product', title: 'BCVE-6124: map integration' }),
    })])
    expect(envelope.payload.excluded_ledger).toEqual([expect.objectContaining({ id: 'example/product#11', disposition: 'excluded_mixed_defect_key', metadata: expect.objectContaining({ linkedJiraComments: [{ key: 'BCVE-9001', body: expect.stringContaining('/pull/11') }] }) })])
    expect(calls.filter(args => args[0] === 'search')).toEqual(expect.arrayContaining([
      ['search', 'prs', 'BCVE-6124', '--match', 'title', '--limit', '1000', '--json', 'number,title,url,repository'],
      ['search', 'prs', 'BCVE-7001', '--match', 'title', '--limit', '1000', '--json', 'number,title,url,repository'],
    ]))
    expect(calls.filter(args => args[0] === 'search')).toHaveLength(2)
    expect(calls.filter(args => args[0] === 'pr' && args[1] === 'view')).toHaveLength(2)
    expect(renderGithubEligibleCapture(envelope.payload)).toMatchObject({ eligible_issue_keys: ['BCVE-6124', 'BCVE-7001'] })
  })

  it('paces live title searches so a complete inventory cannot exhaust GitHub search quota mid-capture', async () => {
    const waits = []
    await captureGithubProviderEnvelope({ sourceContract, coordinates, jiraCatalog, runGh, now: () => '2026-08-10T01:00:00.000Z', searchIntervalMs: 2100, wait: async milliseconds => { waits.push(milliseconds) } })
    expect(waits).toEqual([2100])
  })

  it('rejects altered eligibility and every search/view/diff failure before returning an envelope', async () => {
    await expect(captureGithubProviderEnvelope({ sourceContract, coordinates, jiraCatalog: { ...jiraCatalog, provider: { source_partition: { ...jiraCatalog.provider.source_partition, included_keys: ['BCVE-7001'] } } }, runGh })).rejects.toThrow(/classify/i)
    await expect(captureGithubProviderEnvelope({ sourceContract, coordinates, jiraCatalog, runGh: async args => args[0] === 'search' ? 'not-json' : runGh(args) })).rejects.toThrow(/search/i)
    await expect(captureGithubProviderEnvelope({ sourceContract, coordinates, jiraCatalog, runGh: async args => args[0] === 'search' ? Promise.reject(new Error('network')) : runGh(args) })).rejects.toThrow(/search.*failed/i)
    await expect(captureGithubProviderEnvelope({ sourceContract, coordinates, jiraCatalog, runGh: async args => args[0] === 'pr' && args[1] === 'view' ? Promise.reject(new Error('network')) : runGh(args) })).rejects.toThrow(/metadata.*failed/i)
    await expect(captureGithubProviderEnvelope({ sourceContract, coordinates, jiraCatalog, runGh: async args => args[0] === 'search' ? JSON.stringify([{ number: 10, title: 'OTHER-1: unrelated', url: 'https://github.com/example/product/pull/10', repository: { nameWithOwner: 'example/product' } }]) : runGh(args) })).resolves.toMatchObject({ payload: { included_ledger: [] } })
    await expect(captureGithubProviderEnvelope({ sourceContract, coordinates, jiraCatalog, runGh: async args => args[0] === 'pr' && args[1] === 'diff' ? '' : runGh(args) })).rejects.toThrow(/diff/i)
    await expect(captureGithubProviderEnvelope({ sourceContract, coordinates, jiraCatalog, runGh: async args => args[0] === 'pr' && args[1] === 'diff' ? Promise.reject(new Error('network')) : runGh(args) })).rejects.toThrow(/diff.*failed/i)
    const capped = Array.from({ length: 1000 }, (_, index) => ({ number: index + 1, title: 'BCVE-6124: candidate', url: `https://github.com/example/product/pull/${index + 1}`, repository: { nameWithOwner: 'example/product' } }))
    await expect(captureGithubProviderEnvelope({ sourceContract, coordinates, jiraCatalog, runGh: async args => args[0] === 'search' ? JSON.stringify(capped) : runGh(args) })).rejects.toThrow(/cap.*incomplete/i)
  })
})

import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { access, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach } from 'vitest'
import { captureJiraProviderEnvelope, executeJiraProviderAdapter, mapBounded } from '../../lib/frozenEvidence/capture/jiraProviderAdapter.mjs'
import { renderJiraCatalog } from '../../lib/frozenEvidence/capture/jiraCatalog.mjs'
import { fetchIssueComments } from '../../lib/evidence/jiraCommentIO.mjs'
import { buildCampaignCapturePreparation, buildCampaignCaptureRequest, capturePreparationPath } from '../../lib/frozenEvidence/campaignCapture.mjs'

const config = { baseUrl: 'https://jira.example.test', email: 'qa@example.test', token: 'token' }
const contract = Object.freeze({ as_of: '2026-08-10T00:00:00.000Z', jira: { root_key: 'BCVE-6124' } })
const issue = (key, created, description) => ({
  key,
  fields: {
    created,
    updated: '2026-08-09T12:00:00.000Z',
    issuetype: { name: key === 'BCVE-6124' ? 'Feature' : 'Story' },
    description: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: description }] }] },
    comment: { total: 2, comments: [{ id: `${key}-embedded-only` }] },
  },
})

const pages = [
  [issue('BCVE-6124', '2026-08-01T00:00:00.000Z', 'root'), issue('BCVE-7001', '2026-08-02T00:00:00.000Z', 'child')],
  [issue('BCVE-7002', '2026-08-12T00:00:00.000Z', 'late clone')],
]

const fetchTreeAndComments = async (url) => {
  const parsed = new URL(url)
  if (parsed.pathname.endsWith('/search/jql')) {
    const index = parsed.searchParams.get('nextPageToken') ? 1 : 0
    return { ok: true, status: 200, json: async () => ({ issues: pages[index] ?? [], isLast: index === 1, ...(index === 0 ? { nextPageToken: 'page-2' } : {}) }) }
  }
  const key = parsed.pathname.match(/issue\/(BCVE-\d+)\/comment/)?.[1]
  if (!key) throw new Error(`unexpected Jira URL ${url}`)
  return { ok: true, status: 200, json: async () => ({ comments: [{ id: `${key}-comment`, created: '2026-08-09T12:00:00.000Z', body: { type: 'doc' } }], maxResults: 200, startAt: 0, total: 1 }) }
}

const coordinates = lane => ({ case_id: 'BCVE-6124', lane, family: 'jira_catalog' })
const dirs = []
const normalize = value => Array.isArray(value) ? value.map(normalize) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, normalize(value[key])])) : value
const digest = value => createHash('sha256').update(JSON.stringify(normalize(value))).digest('hex')
const campaignConfig = { id: 'fixture-campaign', cases: ['BCVE-6124'], lanes: ['cutoff_clean'], laneContracts: { cutoff_clean: { trials_required: 1 } }, designSources: { 'BCVE-6124': {} }, captureContracts: { 'BCVE-6124': { as_of: contract.as_of } }, qpoCommit: 'a'.repeat(40) }
const relayContract = ({ request, args }) => ({ case_id: request.case_id, lane: request.lane, family: request.family, role: request.openclaw.agentName, output_file: args.output_file, provider_response_path: args.provider_response_path, source_coordinates: args.source_coordinates, source_contract: args.source_contract, qpo_commit: args.qpo_commit, provider_adapter_command: args.provider_adapter_command, worker_command: args.worker_command, dependency: null })
const adapterFixture = async ({ createLaneDirs = true } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'jira-adapter-')); dirs.push(root)
  const outputRoot = join(root, 'output'); const preparation = buildCampaignCapturePreparation({ config: campaignConfig, outputRoot })
  const request = buildCampaignCaptureRequest({ config: campaignConfig, outputRoot, caseId: 'BCVE-6124', lane: 'cutoff_clean', family: 'jira_catalog', preparation })
  const args = request.openclaw.args
  if (createLaneDirs) await mkdir(dirname(args.output_file), { recursive: true })
  await mkdir(join(outputRoot, 'preparation'), { recursive: true })
  await writeFile(join(outputRoot, 'preparation', 'qpo-commit.json'), JSON.stringify({ schema_version: 1, qpo_commit: campaignConfig.qpoCommit, no_replace: true }))
  await writeFile(capturePreparationPath(outputRoot), JSON.stringify(preparation))
  await writeFile(args.manifest_path, JSON.stringify({ requests: [request] }))
  return { outputRoot, request, args, preparation }
}

afterEach(async () => Promise.all(dirs.splice(0).map(path => rm(path, { recursive: true, force: true }))))

describe('Jira frozen-evidence provider adapter', () => {
  it('owns the full root/parent/linked tree, complete descriptions/comments, and cutoff partition', async () => {
    const envelope = await captureJiraProviderEnvelope({ sourceContract: contract, coordinates: coordinates('cutoff_clean'), config, fetchImpl: fetchTreeAndComments })
    const payload = envelope.payload

    expect(envelope).toMatchObject({ schema_version: 1, status: 'complete', coordinates: coordinates('cutoff_clean') })
    expect(payload.issues.map(row => row.key)).toEqual(['BCVE-6124', 'BCVE-7001', 'BCVE-7002'])
    expect(payload.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'BCVE-6124', description_complete: true, comments_complete: true, comments: [expect.objectContaining({ id: 'BCVE-6124-comment' })] }),
    ]))
    expect(payload.source_partition).toEqual(expect.objectContaining({
      as_of: contract.as_of,
      included_keys: ['BCVE-6124', 'BCVE-7001'],
      excluded_keys: ['BCVE-7002'],
      unresolved_keys: [],
    }))
    expect(payload.tree).toEqual({ root_key: 'BCVE-6124', edges: [
      { parent_key: 'BCVE-6124', child_key: 'BCVE-7001' },
      { parent_key: 'BCVE-6124', child_key: 'BCVE-7002' },
    ] })
    expect(renderJiraCatalog(payload, contract).expected_issue_keys).toEqual(['BCVE-6124', 'BCVE-7001', 'BCVE-7002'])
  })

  it('returns identical semantic inventories for both lanes; lane is envelope-only provenance', async () => {
    const cutoff = await captureJiraProviderEnvelope({ sourceContract: contract, coordinates: coordinates('cutoff_clean'), config, fetchImpl: fetchTreeAndComments })
    const shadow = await captureJiraProviderEnvelope({ sourceContract: contract, coordinates: coordinates('design_shadow'), config, fetchImpl: fetchTreeAndComments })

    expect(cutoff.payload).toEqual(shadow.payload)
    expect(cutoff.coordinates).not.toEqual(shadow.coordinates)
  })

  it('fails closed when Jira serves an absent page instead of accepting a self-declared root-only catalog', async () => {
    const absentSecondPage = async url => {
      const parsed = new URL(url)
      if (!parsed.pathname.endsWith('/search/jql')) return fetchTreeAndComments(url)
      const next = parsed.searchParams.get('nextPageToken')
      return { ok: true, status: 200, json: async () => next ? { issues: [], isLast: false, nextPageToken: 'page-3' } : { issues: [pages[0][0]], isLast: false, nextPageToken: 'page-2' } }
    }

    await expect(captureJiraProviderEnvelope({ sourceContract: contract, coordinates: coordinates('cutoff_clean'), config, fetchImpl: absentSecondPage })).rejects.toThrow(/absent page|incomplete/i)
  })

  it('rejects a renderer input that omits source-owned partition or full description evidence', () => {
    const rootOnly = {
      tree: { root_key: 'BCVE-6124', edges: [] },
      issues: [{ key: 'BCVE-6124', comments_complete: true, comments: [], comment_pagination: { complete: true, page_ledger: [{ page: 1, status: 'terminal' }] }, description_complete: true, fields: { description: null } }],
      pagination: { complete: true, page_ledger: [{ page: 1, status: 'terminal' }] },
      truncated: false,
    }
    expect(() => renderJiraCatalog(rootOnly, contract)).toThrow(/partition|as-of|source-owned/i)
  })

  it('retrieves every Jira comment through offset pages and rejects no-progress streams', async () => {
    const seen = []
    const result = await fetchIssueComments({
      issueKey: 'BCFR-5403', config,
      fetchImpl: async url => {
        const startAt = Number(new URL(url).searchParams.get('startAt')); seen.push(startAt)
        const comments = startAt === 0 ? [{ id: '1' }, { id: '2' }] : [{ id: '3' }]
        return { ok: true, status: 200, json: async () => ({ comments, maxResults: 2, startAt, total: 3 }) }
      },
    })
    expect(seen).toEqual([0, 2])
    expect(result.comments.map(comment => comment.id)).toEqual(['1', '2', '3'])
    expect(result.pagination.complete).toBe(true)
  })

  it('bounds comment capture concurrency while preserving input result order', async () => {
    let active = 0; let maximum = 0
    const results = await mapBounded({
      items: ['root', 'child', 'clone'], limit: 2,
      mapper: async item => { active += 1; maximum = Math.max(maximum, active); await Promise.resolve(); active -= 1; return item.toUpperCase() },
    })
    expect(results).toEqual(['ROOT', 'CHILD', 'CLONE'])
    expect(maximum).toBeLessThanOrEqual(2)
  })

  it('rejects a coherent mutable root/cutoff rewrite before Jira fetches', async () => {
    const input = await adapterFixture({ createLaneDirs: false }); const manifest = JSON.parse(await readFile(input.args.manifest_path, 'utf8')); const args = manifest.requests[0].openclaw.args
    args.source_contract = { ...args.source_contract, as_of: '2026-08-11T00:00:00.000Z' }
    args.relay_contract.request_digest = digest(relayContract({ request: manifest.requests[0], args }))
    await writeFile(input.args.manifest_path, JSON.stringify(manifest))
    let calls = 0
    await expect(executeJiraProviderAdapter({ outputRoot: input.outputRoot, caseId: 'BCVE-6124', lane: 'cutoff_clean', family: 'jira_catalog', manifestPath: input.args.manifest_path, providerResponsePath: input.args.provider_response_path, trustedPreparationFor: async () => input.preparation, config, fetchImpl: async () => { calls += 1 } })).rejects.toThrow(/preparation metadata|trusted/i)
    expect(calls).toBe(0)
    await expect(access(dirname(input.args.output_file))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects outside response paths and mutable adapter commands before Jira fetches', async () => {
    const input = await adapterFixture({ createLaneDirs: false }); let calls = 0
    await expect(executeJiraProviderAdapter({ outputRoot: input.outputRoot, caseId: 'BCVE-6124', lane: 'cutoff_clean', family: 'jira_catalog', manifestPath: input.args.manifest_path, providerResponsePath: join(tmpdir(), 'outside-provider.json'), trustedPreparationFor: async () => input.preparation, config, fetchImpl: async () => { calls += 1 } })).rejects.toThrow(/contained/i)
    const manifest = JSON.parse(await readFile(input.args.manifest_path, 'utf8')); const args = manifest.requests[0].openclaw.args
    args.provider_adapter_command = 'node foreign-adapter.mjs'; args.relay_contract.request_digest = digest(relayContract({ request: manifest.requests[0], args }))
    await writeFile(input.args.manifest_path, JSON.stringify(manifest))
    await expect(executeJiraProviderAdapter({ outputRoot: input.outputRoot, caseId: 'BCVE-6124', lane: 'cutoff_clean', family: 'jira_catalog', manifestPath: input.args.manifest_path, providerResponsePath: input.args.provider_response_path, trustedPreparationFor: async () => input.preparation, config, fetchImpl: async () => { calls += 1 } })).rejects.toThrow(/preparation metadata|trusted/i)
    expect(calls).toBe(0)
    await expect(access(dirname(input.args.output_file))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('creates fresh canonical lane parents only after trust validation and publishes no-replace', async () => {
    const input = await adapterFixture({ createLaneDirs: false })
    await expect(access(dirname(input.args.output_file))).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(executeJiraProviderAdapter({ outputRoot: input.outputRoot, caseId: 'BCVE-6124', lane: 'cutoff_clean', family: 'jira_catalog', manifestPath: input.args.manifest_path, providerResponsePath: input.args.provider_response_path, trustedPreparationFor: async () => input.preparation, config, fetchImpl: fetchTreeAndComments })).resolves.toMatchObject({ provider_response_path: input.args.provider_response_path })
    expect(JSON.parse(await readFile(input.args.provider_response_path, 'utf8')).status).toBe('complete')
    await expect(executeJiraProviderAdapter({ outputRoot: input.outputRoot, caseId: 'BCVE-6124', lane: 'cutoff_clean', family: 'jira_catalog', manifestPath: input.args.manifest_path, providerResponsePath: input.args.provider_response_path, trustedPreparationFor: async () => input.preparation, config, fetchImpl: fetchTreeAndComments })).rejects.toThrow(/already exists/i)
  })

  it('rejects a symlinked output root before Jira fetches or provider publication', async () => {
    const input = await adapterFixture(); const link = `${input.outputRoot}-link`; await symlink(input.outputRoot, link)
    let calls = 0
    await expect(executeJiraProviderAdapter({ outputRoot: link, caseId: 'BCVE-6124', lane: 'cutoff_clean', family: 'jira_catalog', manifestPath: join(link, 'preparation', 'capture-manifest.json'), providerResponsePath: join(link, 'frozen-inputs', 'BCVE-6124', 'cutoff_clean', 'jira_catalog.json.provider-response.json'), trustedPreparationFor: async () => input.preparation, config, fetchImpl: async () => { calls += 1 } })).rejects.toThrow(/outputRoot.*non-symlink/i)
    expect(calls).toBe(0)
    await expect(readFile(input.args.provider_response_path)).rejects.toMatchObject({ code: 'ENOENT' })
  })
})

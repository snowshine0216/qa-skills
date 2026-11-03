import { mkdtempSync, mkdirSync, rmSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../../lib/q4-workflow/evidence/store.mjs'
import { captureAttribution } from '../../../../lib/dashboard/quality/attribution-capability.mjs'
import { admitCapturedAttributionSource } from '../../../../lib/dashboard/index.mjs'
import { definitionsFor } from '../../../../lib/sources/definitions.mjs'
import { packageRequest } from '../../../../lib/sources/adapters.mjs'
export const observedAt = '2026-10-28T04:00:00Z'
export const cutoff = '2026-10-28T05:00:00Z'
export const raw = { id: '1', key: 'BCIN-1', fields: { created: '2026-10-27T00:00:00+0800', labels: ['ai-discovered'],
  issuetype: { name: 'Story' }, project: { key: 'BCIN' }, reporter: { accountId: 'other' } } }
export async function attributionNative(cleanup) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'r7-attribution-')), sourceRoot = join(root, 'ledger')
  cleanup.push(() => rmSync(root, { recursive: true, force: true })); mkdirSync(sourceRoot)
  const store = createEvidenceStore({ fixtureRoot: sourceRoot }), calls = []
  const append = async (id, kind, payload, recordedAt = '2026-10-27T03:00:00Z') => {
    const previous = await store.read(id)
    return store.append({ id, kind, payload, recordedAt, expectedRevision: previous?.revisionId ?? null,
      sourceKey: `${id}:${previous?.history.length ?? 0}`, actor: 'QA Progress Reporter' })
  }
  for (const family of ['ai-label-confirmations', 'ai-close-confirmations']) {
    await append(`qp-index-${family}`, 'qa-progress-index', { entries: [] })
  }
  const answer = async (type, values, recordedAt) => {
    const id = type === 'ai-label-confirmation' ? 'qp-d' : 'qp-r'
    await append(id, `qa-progress-${type}`, { schema: 'qa-progress/v1', type, issueKey: 'BCIN-1', reviewer: 'owner',
      sourceRef: 'synthetic-owner-answer', factsDigest: 'unmatched', ...(type === 'ai-label-confirmation'
        ? { labels: ['discovered'] } : { aiClose: true, candidateRevision: 'native-candidate', basis: 'accepted-suggestion' }), ...values }, recordedAt)
    await append(`qp-index-${type === 'ai-label-confirmation' ? 'ai-label-confirmations' : 'ai-close-confirmations'}`,
      'qa-progress-index', { entries: [id] }, recordedAt)
  }
  const bytes = () => readdirSync(sourceRoot).sort().map(name => [name, readFileSync(join(sourceRoot, name), 'utf8')])
  const capability = (rows = [raw]) => {
    const definitions = definitionsFor([{ sourceId: 'ai-labels' }, { sourceId: 'ai-label-candidates' }])
    return { sourceRoot, approvedReviewer: 'owner', readerId: 'r7-native', request: (...args) => {
      calls.push({ method: args[1], path: args[2] })
      return packageRequest({ schema: 'qa-progress-source-package/v1', search: definitions.map((d, i) => ({
        jql: d.query, pages: [{ token: null, response: { issues: i ? [] : typeof rows === 'function' ? rows() : rows } }],
      })) })(...args)
    } }
  }
  const capture = async (rows = [raw], at = observedAt) => {
    const attribution = capability(rows)
    const before = bytes()
    const { source } = await admitCapturedAttributionSource({ root, attribution, captured: captureAttribution(attribution), clock: () => at })
    if (JSON.stringify(bytes()) !== JSON.stringify(before)) throw new Error('NATIVE_LEDGER_MUTATED')
    return { id: source.id, path: source.path, sha256: source.sha256, envelope: source }
  }
  return { root, sourceRoot, append, answer, capability, capture, bytes, calls }
}

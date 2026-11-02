import { mkdtempSync, realpathSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireCandidates } from '../../../../lib/rca-candidates/acquire.mjs'
import { candidateRequest } from '../../../../lib/rca-candidates/request.mjs'
export const fixture = () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-rca-')))
  return { root, appDbPath: join(root, 'metrics.sqlite'), dbPath: join(root, 'review.sqlite') }
}
export const issue = (id, key = `SYN-${id}`) => ({ id, key, fields: { summary: 'Synthetic customer defect', resolutiondate: '2026-10-26T04:00:00Z', status: { name: 'Done' }, resolution: { name: 'Fixed' } } })
export const scope = { from: '2026-10-25', until: '2026-10-28' }
export function sourcePackage(input, rows = [issue('1')], partial = false) {
  const { definition } = candidateRequest({ captureId: 'package', ...input })
  return { schema: 'qa-progress-source-package/v1', search: [{ jql: definition.query, pages: [
    { token: null, response: { issues: rows, nextPageToken: 'second' } },
    { token: 'second', ...(partial ? { error: { status: 403 } } : { response: { issues: [] } }) },
  ] }] }
}
export async function capture(root, id, rows = [issue('1')], extra = {}) {
  const { partial = false, at = '2026-10-28T04:00:00Z', ...input } = extra
  const result = await acquireCandidates({ captureId: id, ...scope, ...input }, { fixtureRoot: root,
    sourcePackage: sourcePackage({ ...scope, ...input }, rows, partial) }, {
    clock: () => at, intake: async () => ({ status: 'pending' }),
  })
  const manifest = JSON.parse(readFileSync(join(root, result.manifest.path)))
  return { result, descriptor: manifest.sources.at(-1) }
}

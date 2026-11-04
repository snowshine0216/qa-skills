import { substantiveEntry } from './authority.mjs'
import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { reviewInstant } from '../source.mjs'
import { memoByIdentity } from './identity-memo.mjs'
export const prId = entry => `pr:${canonicalJson([entry.repository, entry.number])}`
function projectFresh(data) {
  if (data.schema !== 'qa-progress-github-pr-evidence/v1' || !Array.isArray(data.entries) ||
    data.entries.some(entry => entry.repository !== 'mstr-kiai/web-dossier' || !Number.isSafeInteger(entry.number) || entry.number < 1)) throw new Error('INVALID_PR_EVIDENCE')
  return { observedAt: data.entries.map(entry => entry.observedAt).filter(reviewInstant).sort().at(-1) ?? null,
    prEvidence: data, items: data.entries.map(entry => ({ id: prId(entry), key: `${entry.repository}#${entry.number}`,
      stream: 'script-fix', kind: 'pull-request', eventTime: reviewInstant(entry.mergedAt) ? entry.mergedAt : null,
      observedAt: reviewInstant(entry.observedAt) ? entry.observedAt : null,
      sourceRef: `https://github.com/${entry.repository}/pull/${entry.number}`, pr: substantiveEntry(entry, data.acquisition) })), gaps: data.gaps,
    coverage: [{ stream: 'script-fix', read: data.search.status, historicalCoverage: 'partial', populationKey: 'retained-automation-prs' }] }
}
// Every retained PR record projects the same envelope to find itself; project each parsed envelope once.
export const projectPrEvidence = memoByIdentity(projectFresh)

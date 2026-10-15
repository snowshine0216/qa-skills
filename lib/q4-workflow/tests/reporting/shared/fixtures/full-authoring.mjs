import { readFileSync } from 'node:fs'
import { digestBytes } from '../../../../evidence/codec.mjs'
import { isReviewRecord } from '../../../../review/projection.mjs'

export async function fullAuthoring(checkpoint, store) {
  const bindings = checkpoint.snapshot.projection.bindings
  const sources = await Promise.all(bindings.slice(1).map(ref => store.read(ref.id, { revision: ref.revisionId })))
  const results = sources.map(source => source.history.findLast(record => !isReviewRecord(record)))
  const sourceLinks = bindings.map(ref => `[${ref.id}](q4:${ref.id}@${ref.revisionId}#${ref.digest})`).join('\n\n')
  const resultBindings = results.map(result => {
    const s = result.snapshot
    return `| ${result.id} | ${s.target.artifact}/${s.target.environment}/${s.target.configuration} | ${s.scope} | ` +
      `${s.attempts.map(attempt => attempt.attemptId).join(', ')} | ${s.verdict ?? 'no terminal verdict'}/${s.lifecycle} | ` +
      `${result.revisionId}#${result.digest} |`
  }).join('\n')
  const weekly = readFileSync(new URL('../../weekly/fixtures/accepted-full-weekly.md', import.meta.url), 'utf8')
  const census = weekly.slice(weekly.indexOf('| Unit |'), weekly.indexOf('\n\nSource register'))
  const render = text => text.replaceAll('{{SOURCE_LINKS}}', sourceLinks).replaceAll('{{RESULT_BINDINGS}}',
    '| Work | Exact target | Scope | Attempts | Result/lifecycle | Exact result revision/digest |\n' +
    '| --- | --- | --- | --- | --- | --- |\n' + resultBindings).replaceAll('{{FULL_CENSUS}}', census)
  const document = text => ({ markdown: render(text), sha256: digestBytes(render(text)) })
  return { binding: checkpoint.snapshot.authoringBinding, weekly: document(weekly),
    detail: document(readFileSync(new URL('./accepted-full-detail.md', import.meta.url), 'utf8')),
    selectedResults: results.slice(0, 3).map(result => ({ id: result.id, revisionId: result.revisionId, digest: result.digest,
      decisionRelevance: 'Prioritize exact-target evidence and prerequisite decisions',
      value: { state: 'unknown', reason: 'Customer recovery and operational value unestablished' } })), claims: [],
    origin: { kind: 'supplied', actor: 'fixture-author', actualAt: '2026-10-16T16:06:00+08:00',
      provenance: 'Explicit authored accepted-preview regression fixture; no actual model dispatch' } }
}

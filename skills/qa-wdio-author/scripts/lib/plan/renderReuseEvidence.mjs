const listed = (value) => Array.isArray(value) ? value : []
const present = (value) => String(value ?? '').trim()
const cell = (value) => present(value).replaceAll('|', '\\|')
const row = (cells) => `| ${cells.map(cell).join(' | ')} |`

function renderSearches(operation) {
  return [
    '**Searches**',
    '',
    ...listed(operation.searches).map((search) => `- \`${search}\``),
  ].join('\n')
}

function renderSimilarSpecs(operation) {
  const rows = listed(operation.similarSpecs)
    .map((spec) => row([`${spec.path}:${spec.line}`]))
  return [
    '**Similar specs**',
    '',
    '| path:line |',
    '|---|',
    ...rows,
  ].join('\n')
}

function renderCandidates(operation) {
  const rows = listed(operation.candidates).map((candidate) => row([
    candidate.path,
    candidate.method,
    candidate.sourceSha256,
    candidate.compatibility,
  ]))
  return [
    '**Candidates**',
    '',
    '| path | method | source SHA-256 | compatibility / rejection |',
    '|---|---|---|---|',
    ...rows,
  ].join('\n')
}

function renderOperation(operation) {
  const rationale = present(operation.minimalChange)
    || present(operation.newSurfaceReason)
    || '**none**'
  return [
    `### \`${operation.id}\``,
    '',
    '| field | value |',
    '|---|---|',
    row(['Steps', listed(operation.caseStepRefs).map((ref) => `\`${ref}\``).join(', ')]),
    row(['Behavior', operation.behavior]),
    row(['Decision', `\`${operation.decision}\``]),
    row(['Owner', operation.ownerPath || '**none**']),
    row(['Method', operation.method || '**none**']),
    row(['Minimal change / new surface reason', rationale]),
    '',
    renderSearches(operation),
    '',
    renderSimilarSpecs(operation),
    '',
    renderCandidates(operation),
  ].join('\n')
}

export function renderReuseEvidence(reuseEvidence) {
  if (!reuseEvidence) return null
  const operations = listed(reuseEvidence.operations)
  return [
    '## Page-object reuse',
    '',
    `Source revision: \`${present(reuseEvidence.sourceRevision)}\``,
    '',
    ...(operations.length > 0
      ? operations.map(renderOperation)
      : ['**none**']),
  ].join('\n')
}

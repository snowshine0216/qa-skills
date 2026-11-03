{
const { html, primitiveText, record } = globalThis.qaCalendarJsonDisplay

function observationHtml(envelope) {
  const observedAt = envelope.updatedAt ?? envelope.observedAt
  if (observedAt != null) return `Observed at ${html(observedAt)}`
  if (envelope.observedDate != null) return `Observed date ${html(envelope.observedDate)} (date precision)`
  return 'Observation clock unknown'
}

const qualificationFor = (source, claimIndex) => {
  const sidecar = source?.qualification
  if (sidecar?.schema !== 'qa-progress-calendar-source-qualification/v1' ||
    sidecar.metricId !== 'rtt-outcomes' || !Array.isArray(sidecar.claims)) return null
  const matches = sidecar.claims.filter(item => item?.claimIndex === claimIndex)
  return matches.length === 1 ? matches[0] : null
}

function claimHtml(rawClaim, claimIndex, source) {
  const claim = record(rawClaim) ? rawClaim : null
  const qualification = qualificationFor(source, claimIndex)
  const verified = qualification?.state === 'complete-interval'
  const fields = claim ? `<b>${html(claim.stream, 'unknown')} · ${html(claim.populationKey, 'unknown')}</b>
    <span>Read ${html(claim.read, 'unknown')} · Source-reported historical coverage ${html(claim.historicalCoverage, 'unknown')}</span>
    <span>Observed at ${html(claim.observedAt, 'unknown')} · Knowledge cutoff ${html(claim.knowledgeCutoff, 'unknown')}</span>
    <span>Window ${html(claim.window, 'null')}</span><span>Proof ${html(claim.proofRefs, 'null')}</span>
    <span>Gaps ${html(claim.gaps, 'null')}</span>` : ''
  return `<li><span>Raw claim [${claimIndex}] ${html(rawClaim)}</span>${fields}
    <span>${verified ? 'Verified complete coverage for the declared interval of the RTT verification-event population.' :
      'Does not establish complete coverage for this metric population and interval.'}</span>
    <span>Qualification ${html(qualification?.reason)}</span></li>`
}

function referenceLinks(refs, kind, identity, route, label) {
  if (refs === undefined) return ''
  if (!Array.isArray(refs)) return `<span class="evidence-unavailable">Raw ${kind} references ${html(refs)}</span>`
  return refs.map((ref, index) => record(ref) && primitiveText(ref.path)
    ? `<a href="${route}?${identity}&amp;${kind}=${index}"${route === '/api/evidence' ? ' target="_blank" rel="noopener"' : ''}>${label} · ${html(ref.path)}</a>`
    : `<span class="evidence-unavailable">Raw ${kind} [${index}] ${html(ref)}</span>`).join('')
}

function evidenceLinks(source, envelope) {
  if (source.evidenceAvailable === false) return '<span class="evidence-unavailable">Evidence unavailable for this exact retained candidate.</span>'
  if (![source.id, source.path, source.sha256].every(primitiveText)) {
    return `<span class="evidence-unavailable">Evidence identity unavailable · ${html({ id: source.id, path: source.path, sha256: source.sha256 })}</span>`
  }
  const identity = `id=${encodeURIComponent(source.id)}&amp;sourcePath=${encodeURIComponent(source.path)}&amp;sourceSha256=${encodeURIComponent(source.sha256)}`
  return `<a href="/api/evidence?${identity}" target="_blank" rel="noopener">Inspect immutable source</a>${referenceLinks(envelope.inputs, 'input', identity, '/api/evidence', 'Upstream evidence')}${referenceLinks(envelope.downloads, 'artifact', identity, '/api/download', 'Retained package')}`
}

function diagnosticHtml(item) {
  const value = record(item) ? item : null
  return `<li><span>Raw diagnostic ${html(item)}</span><b>${html(value?.code, 'COVERAGE_DIAGNOSTIC_INVALID')}</b> · ${html(value?.action, 'No action recorded.')}</li>`
}

function sourceHtml(source) {
  const envelope = record(source.envelope) ? source.envelope : {}
  const coverage = record(source.coverage) ? source.coverage : null
  const claims = Array.isArray(coverage?.claims) ? coverage.claims : []
  const diagnostics = Array.isArray(coverage?.diagnostics) ? coverage.diagnostics : []
  const qualified = Array.isArray(source.qualification?.diagnostics) ? source.qualification.diagnostics : []
  const rawClaims = coverage && Object.hasOwn(coverage, 'claims') && !Array.isArray(coverage.claims)
    ? `<p>Raw claims container ${html(coverage.claims)}</p>` : ''
  const rawDiagnostics = coverage && Object.hasOwn(coverage, 'diagnostics') &&
    !Array.isArray(coverage.diagnostics)
    ? `<p>Raw diagnostics container ${html(coverage.diagnostics)}</p>` : ''
  const rawCoverage = !coverage || coverage.schema !== 'qa-progress-calendar-coverage/v1'
    ? `<p>Raw coverage container ${html(source.coverage, 'null')}</p>` : ''
  return `<details class="source"><summary>${html(source.id)} · ${html(source.path)}</summary><div class="source-body">
    <p>${observationHtml(envelope)}</p><p>SHA-256 ${html(source.sha256)}</p>${rawCoverage}${rawClaims}${rawDiagnostics}
    <ul class="coverage-claims">${claims.map((claim, index) => claimHtml(claim, index, source)).join('') || '<li>No recognized coverage claim.</li>'}</ul>
    <ul class="coverage-diagnostics">${[...diagnostics, ...qualified].map(diagnosticHtml).join('') || '<li>No additional coverage diagnostic.</li>'}</ul>
    <nav class="source-links" aria-label="Retained source evidence">${evidenceLinks(source, envelope)}</nav></div></details>`
}

globalThis.qaCalendarSources = { sourceHtml }
}

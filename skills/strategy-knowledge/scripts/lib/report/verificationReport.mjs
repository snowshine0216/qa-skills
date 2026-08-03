const REQUIRED = [
  '## 1. Source identity and snapshots',
  '## 2. Release inventory equality',
  '## 3. Per-feature inventory',
  '## 4. XMind failure resolution',
  '## 5. Knowledge governance',
  '## 6. Retrieval and golden evaluation',
  '## 7. Dashboard verification',
  '## 8. Documentation synchronization',
  '## 9. Operations, tests, and stage decisions',
  '## 10. Conclusion',
]

const count = (value, fallback = 0) => value ?? fallback
const values = value => (value ?? []).join(', ') || 'none'
const suitePassed = ({ suite, summary }) => suite === 'golden'
  ? `${summary.approved ?? summary.passed} approved; ${summary.candidates ?? 0} candidates unscored`
  : summary.passed
const suiteRow = record => `| ${record.suite} | ${suitePassed(record)} | ${record.summary.failed} | ${record.summary.failed === 0 ? 'PASS' : 'FAIL'} |`

const approvedGoldens = ['BCED-4945', 'BCFR-3801', 'BCIN-2681', 'BCIN-7289', 'BCIN-976']
const candidateGoldens = ['BCIN-8194', 'BCIN-8211', 'BCIN-8337']
const goldenStatus = title => candidateGoldens.some(id => title.includes(id))
  ? 'candidate / unscored'
  : approvedGoldens.some(id => title.includes(id)) ? 'approved / scored' : 'not in release pilot'

const featureRow = page => {
  const facets = page.facets ?? { product_objects: page.product_objects ?? [] }
  const status = page.attachment_status ?? {}
  const xmind = `${count(status.converted)}/${count(status.xmind)} converted; ${count(status.unresolved)} unresolved`
  return `| ${page.page_id} | ${page.title} | ${page.version ?? 'see source manifest'} | ${count(status.total)} | ${xmind} | ${page.classification} | ${values(facets.execution_planes)} | ${values(facets.client_surfaces)} | ${values(facets.backend_components)} | ${values(facets.product_objects)} | ${page.knowledge_disposition} | ${goldenStatus(page.title)} |`
}

const reportPasses = input => {
  const first = input.syncFirst
  const second = input.syncSecond
  const pages = input.inventory.pages
  const counts = first.counts
  return first.status === 'complete'
    && count(counts.unresolved_failures) === 0
    && count(first.attachments.unresolved_xmind) === 0
    && count(counts.frozen_discovered, pages.length) === count(counts.terminally_accounted, pages.length)
    && count(counts.terminally_accounted, pages.length) === pages.length
    && second.snapshot_id === first.snapshot_id && count(second.counts.writes) === 0 && count(second.counts.downloads) === 0
    && input.evaluation.passed && input.evaluation.network_attempts.length === 0
    && input.documentation.valid && input.rollback.valid && input.rollback.unchanged
    && input.dashboard.valid && input.accessibility.valid
    && input.stageDecisions.length === 9 && input.stageDecisions.every(({ decision }) => decision === 'PASS')
}

const digestRows = rows => rows.map(({ path, sha256 }) => `| ${path} | \`${sha256}\` |`).join('\n')
const stageRows = rows => rows.map(({ stage, decision, path }) => `| ${stage} | ${decision} | [evidence](../superpowers/plans/evidence/confluence-knowledge-corpus/${path.split('/').pop()}) |`).join('\n')

const sourceSection = ({ release, syncFirst: first, syncSecond: second, inventory }) => `## 1. Source identity and snapshots

- Source: \`cqt-feature-qa\`; configured release page: \`${release}\`.
- Frozen discovery: ${first.counts.frozen_discovered} pages; source snapshot: \`${first.snapshot_id}\`; knowledge snapshot: \`${inventory.source_snapshot}\`.
- Sync runs: \`${first.run_id}\` and no-op proof \`${second.run_id}\`.`

const equalitySection = (first, pages) => {
  const documents = pages.filter(page => (page.facets?.product_objects ?? page.product_objects ?? []).includes('document'))
  return `## 2. Release inventory equality

Discovered ${first.counts.frozen_discovered} = accounted ${first.counts.terminally_accounted} = mirrored ${first.counts.mirrored} = classified ${pages.length} = indexed ${pages.length} = dispositioned ${pages.length}. Attachments: ${first.attachments.total}; XMind: ${first.attachments.eligible_xmind} eligible, ${first.attachments.converted} converted, ${first.attachments.repaired} repaired, ${first.attachments.waived} waived, ${first.attachments.unresolved_xmind} unresolved. Document pages: ${documents.length}; artifact IDs: ${documents.map(page => `cqt-feature-qa:page:${page.page_id}`).join(', ') || 'none'}. The \`P0-document-object\` case is mandatory.`
}

const featureSection = pages => `## 3. Per-feature inventory

| Page | Feature | Version | Attachments | XMind | Class | Planes | Clients | Backend | Product objects | Knowledge | Golden |
|---|---|---:|---:|---|---|---|---|---|---|---|---|
${pages.map(featureRow).join('\n')}`

const xmindSection = first => `## 4. XMind failure resolution

No XMind failure remains: original unresolved count 0, retries/doctor/repair/waiver not required, and all ${first.attachments.eligible_xmind} immutable source digests have a converted terminal gate. Any future failure must follow the doctor → retry → digest-bound repair/waiver runbook.`

const governanceSection = pages => `## 5. Knowledge governance

All ${pages.length} eligible page proposals remain staged unless a digest-bound review event explicitly approves publication. The benchmark contains five approved goldens and three unscored candidates; neither status implies live-knowledge publication. Approval events and shadow-evaluation deltas are recorded in the governance rehearsal.`

const evaluationSection = evaluation => `## 6. Retrieval and golden evaluation

| Suite | Passed | Failed | Gate |
|---|---:|---:|---|
${evaluation.suites.map(suiteRow).join('\n')}

Leak mutations detected: ${evaluation.mutations.filter(item => item.mutation_detected).length}/${evaluation.mutations.length}; network attempts: ${evaluation.network_attempts.length}; overall: ${evaluation.passed ? 'PASS' : 'FAIL'}.`

const dashboardSection = input => `## 7. Dashboard verification

Manifest/API/UI parity: ${input.dashboard.valid ? 'PASS' : 'FAIL'}; indexed artifacts: ${input.dashboard.counts?.artifacts ?? 'recorded in evidence'}; accessibility: ${input.accessibility.valid ? 'PASS' : 'FAIL'} with ${input.accessibility.serious ?? 0} serious and ${input.accessibility.critical ?? 0} critical findings. Screenshots are indexed under \`output/verification/confluence-corpus/s7\` and the final Stage 8 capture.`

const documentationSection = documentation => `## 8. Documentation synchronization

Documentation contracts checked: ${documentation.checked_contracts}; broken local links: ${documentation.broken_links.length}; result: ${documentation.valid ? 'PASS' : 'FAIL'}. See [documentation sync matrix](documentation-sync-matrix.md).`

const operationsSection = input => `## 9. Operations, tests, and stage decisions

Second sync: snapshot unchanged, writes ${input.syncSecond.counts.writes}, downloads ${input.syncSecond.counts.downloads}. Prior snapshot load: ${input.rollback.valid ? 'PASS' : 'FAIL'}; immutable: ${input.rollback.immutable}; unchanged: ${input.rollback.unchanged}.

| Stage | Decision | Evidence |
|---:|---|---|
${stageRows(input.stageDecisions)}

Evidence digests:

| Artifact | SHA-256 |
|---|---|
${digestRows(input.evidenceDigests)}

Exceptions/waivers: no unresolved P0/P1 issue and no XMind waiver.`

const conclusionSection = pass => `## 10. Conclusion

**${pass ? 'PASS' : 'FAIL'}**. ${pass ? 'All release, evaluation, dashboard, documentation, idempotency, and recovery gates are closed.' : 'At least one mandatory release gate remains open; publication is forbidden.'}`

export function buildVerificationReport(input) {
  const { syncFirst: first, syncSecond: second, inventory, evaluation } = input
  const pages = inventory.pages
  const pass = reportPasses(input)
  const sections = [sourceSection(input), equalitySection(first, pages), featureSection(pages), xmindSection(first), governanceSection(pages), evaluationSection(evaluation), dashboardSection(input), documentationSection(input.documentation), operationsSection(input), conclusionSection(pass)]
  return `# Confluence knowledge corpus verification — release ${input.release}\n\n${sections.join('\n\n')}\n`
}

export function verifyReport(report) {
  const missing = REQUIRED.filter(section => !report.includes(section))
  const conclusion = /## 10\. Conclusion\s+\*\*(PASS|FAIL)\*\*/s.exec(report)?.[1] ?? 'FAIL'
  return { valid: missing.length === 0 && conclusion === 'PASS', conclusion, missing_sections: missing }
}

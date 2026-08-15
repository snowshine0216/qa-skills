import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { buildRawDiffIndexRows, renderRawDiffIndex, splitPatch } from '../../evidence/rawDiffSplit.mjs'
import { renderExclusionTable } from '../../evidence/backtestCutoff.mjs'
import { designEvidenceExcluded } from '../designEvidencePolicy.mjs'

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const markdown = value => String(value ?? '').replace(/\r\n/g, '\n')
const text = value => typeof value === 'string' ? value : value && typeof value === 'object'
  ? (value.text ?? value.content?.map(text).join('') ?? '') : ''
const table = (head, rows) => [head, head.replace(/[^|]/g, '-').replace(/-\|-/g, '|'), ...rows].join('\n')
const isInternalDefect = type => ['defect', 'bug'].includes(String(type ?? '').trim().toLowerCase())
const repositorySlug = row => String(row?.metadata?.repository ?? row?.id?.split('#')[0] ?? 'unknown-repository').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const githubChangeIds = rows => {
  const counts = rows.reduce((all, row) => all.set(row.pr_number, (all.get(row.pr_number) ?? 0) + 1), new Map())
  const ids = rows.map(row => counts.get(row.pr_number) > 1 ? `PR-${row.pr_number}-${repositorySlug(row)}` : `PR-${row.pr_number}`)
  if (new Set(ids).size !== ids.length) throw new Error('QPO Phase-1 projection requires unique repository-qualified PR identities')
  return ids
}
const prNarrative = ({ id, row }) => {
  const metadata = row.metadata ?? {}
  const commits = (metadata.commits ?? []).map(commit => `- ${commit.oid ?? '—'} ${commit.message ?? '—'}`).join('\n') || '_no commit ledger_'
  return `## ${id}\n\n- Repository: ${metadata.repository ?? '—'}\n- URL: ${metadata.url ?? '—'}\n- State: ${row.state ?? '—'}\n- Title: ${metadata.title ?? '—'}\n\n### Description\n\n${metadata.body || '_no PR description_'}\n\n### Commits\n\n${commits}\n`
}
const file = async ({ laneRoot, path, body }) => {
  const full = join(laneRoot, path); const bytes = Buffer.from(body)
  await mkdir(dirname(full), { recursive: true })
  try { await writeFile(full, bytes, { flag: 'wx' }) } catch (error) {
    if (error?.code !== 'EEXIST' || !Buffer.from(await readFile(full)).equals(bytes)) throw error
  }
  return Object.freeze({ source_path: relative(laneRoot, full), target_path: `context/${path.slice('qpo-phase1/'.length)}`, byte_size: bytes.length, sha256: sha256(bytes) })
}
const jiraFiles = async ({ laneRoot, caseId, provider }) => {
  const issues = provider?.issues ?? []
  const partition = provider?.source_partition
  if (!partition || !Array.isArray(partition.rows) || typeof partition.as_of !== 'string') throw new Error('QPO Phase-1 projection requires a complete Jira source partition')
  const main = issues.find(issue => issue.key === caseId)
  if (!main) throw new Error('QPO Phase-1 projection requires the feature root Jira issue')
  const partitionByKey = new Map(partition.rows.map(row => [row?.key, row]))
  const rootPartition = partitionByKey.get(caseId)
  if (rootPartition?.excluded !== false || !(partition.included_keys ?? []).includes(caseId)) throw new Error('QPO Phase-1 projection requires the feature root to be included by the cutoff partition')
  if (isInternalDefect(main.fields?.issuetype?.name) || isInternalDefect(rootPartition.type)) throw new Error('QPO Phase-1 projection refuses a Defect or Bug feature root')
  const visibleIssues = issues.filter(issue => {
    if (issue.key === caseId) return true
    const row = partitionByKey.get(issue.key)
    return row?.excluded === false && (partition.included_keys ?? []).includes(issue.key) && !isInternalDefect(issue.fields?.issuetype?.name) && !isInternalDefect(row.type)
  })
  const fields = main.fields ?? {}; const description = text(fields.description)
  const comments = fields.comment?.comments ?? main.comments ?? []
  const issue = `# Jira Issue: ${caseId}\n\n- Type: ${fields.issuetype?.name ?? '—'}\n- Status: ${fields.status?.name ?? '—'}\n- Summary: ${fields.summary ?? '—'}\n\n## Description\n\n${description || '_no description_'}\n\n## Comments\n\n${comments.map(comment => `- ${text(comment.body)}`).join('\n') || '_no comments_'}\n\n## Acceptance Criteria\n\n${description ? table('| ac_id | ac_text | source |', [`| AC1 | ${description.replace(/\|/g, '\\|')} | derived |`]) : '_no acceptance criteria found_'}\n`
  const relatedRows = visibleIssues.map(issue => `| ${issue.key === caseId ? 'parent' : 'child'} | ${issue.key} | ${issue.fields?.issuetype?.name ?? '—'} | ${issue.fields?.status?.name ?? '—'} |`)
  const related = `## Linked Key Inventory\n\n${table('| relation | key | type | status |', relatedRows)}\n`
  const result = { status: partition.status === 'complete' ? 'ok' : partition.status, rows: partition.rows, excludedKeys: partition.excluded_keys ?? [], includedKeys: partition.included_keys ?? [], unresolved: partition.unresolved_keys ?? [], failures: [], asOf: partition.as_of, excludeDefects: false }
  const inventory = { schema_version: 1, feature_id: caseId, status: result.status, as_of: result.asOf, exclude_defects: false, retained_keys: result.includedKeys, excluded_keys: result.excludedKeys, rows: partition.rows.map(row => ({ ...row, provenance: ['jira_tree'] })), evidence_rows: [], quarantined_evidence_rows: [], gaps: [] }
  const cutoff = { feature_id: caseId, as_of: result.asOf, exclude_defects: false, status: result.status, excluded_keys: result.excludedKeys, included_keys: result.includedKeys, unresolved_keys: result.unresolved, failures: [], rows: result.rows }
  const cutoffMd = `# Backtest Cutoff Ledger: ${caseId}\n\n- as-of: ${result.asOf}\n- exclude-defects: no\n- status: ${result.status}\n- excluded: ${result.excludedKeys.join(', ') || '(none)'}\n\n${renderExclusionTable(result)}\n`
  return Promise.all([
    file({ laneRoot, path: `qpo-phase1/jira_issue_${caseId}.md`, body: issue }), file({ laneRoot, path: `qpo-phase1/jira_related_issues_${caseId}.md`, body: related }),
    file({ laneRoot, path: `qpo-phase1/phase1_key_inventory_${caseId}.json`, body: `${JSON.stringify(inventory, null, 2)}\n` }),
    file({ laneRoot, path: `qpo-phase1/backtest_cutoff_${caseId}.json`, body: `${JSON.stringify(cutoff, null, 2)}\n` }),
    file({ laneRoot, path: `qpo-phase1/backtest_cutoff_${caseId}.md`, body: cutoffMd }),
  ])
}
const githubFiles = async ({ laneRoot, caseId, provider }) => {
  const included = (provider?.included_ledger ?? []).filter(row => row?.generatorVisible !== false)
  const searchRows = (provider?.search_ledger ?? []).map(row => `| ${row.issue_key} | child | yes | ${(row.matches ?? []).length} | dispatch_key_set |`)
  const identities = githubChangeIds(included)
  const changes = included.map((row, index) => ({ row, id: identities[index], patch: markdown(row.diff?.content) }))
  const diff = `Evidence-Status: ${changes.length ? 'available' : 'legitimately_empty'}\n\n# GitHub Diff: ${caseId}\n\n## Keys Searched\n\n${table('| key | relation | searched | matches | source |', searchRows)}\n\n${changes.map(prNarrative).join('\n') || '_no matching changes found_'}\n`
  const traceRows = changes.map(({ id, row }) => `| ${id} | pull_request | ${row.state === 'open' ? 'open' : 'merged'} | ${row.metadata?.repository ?? '—'} | ${row.metadata?.title ?? '—'} | — | — | — | — | Re-check ${row.metadata?.url ?? id} |`)
  const trace = `## GitHub Traceability\n\n${table('| change_id | source | state | component | changed_condition | shared_consumers | state_transition | boundary | surfaces | regression_oracle |', traceRows)}\n${changes.length ? '' : '\n_no matching changes found_\n'}`
  const captures = changes.map(({ id, row, patch }) => ({ change: { changeId: id, source: 'pull_request', url: row.metadata?.url, traceabilityRow: id }, parts: splitPatch(patch) }))
  const indexRows = buildRawDiffIndexRows(captures)
  const rows = await Promise.all([file({ laneRoot, path: `qpo-phase1/github_diff_${caseId}.md`, body: diff }), file({ laneRoot, path: `qpo-phase1/github_traceability_${caseId}.md`, body: trace }), file({ laneRoot, path: `qpo-phase1/github_raw_diff_${caseId}/index.md`, body: renderRawDiffIndex(caseId, indexRows) })])
  const patchRows = await Promise.all(captures.flatMap(({ change, parts }) => parts.map(part => file({ laneRoot, path: `qpo-phase1/github_raw_diff_${caseId}/${parts.length === 1 ? `${change.changeId}.patch` : `${change.changeId}.part${String(part.index).padStart(2, '0')}.patch`}`, body: part.text }))))
  return [...rows, ...patchRows]
}
const designFiles = async ({ laneRoot, caseId, providers }) => {
  const confluence = providers.confluence_se; const figma = providers.figma
  const source = confluence?.exported_body?.body ?? (confluence?.exported_body?.path ? await readFile(confluence.exported_body.path, 'utf8') : '')
  const design = `# Confluence Design: ${caseId}\n\nSource: ${confluence?.source_url ?? '—'}\n\n${source || '_no design source_'}\n`
  const contracts = `## Design Contracts\n\n${source ? table('| contract_id | category | source_section | verbatim_text | testable_assertion |', [`| CT1 | A | Design | ${markdown(source).replace(/\n/g, ' ').replace(/\|/g, '\\|')} | Validate the documented design behavior. |`]) : '_no design contracts extracted_'}\n`
  const frameRows = (figma?.views ?? []).map(view => `| ${view.requested_view}.png | ${view.sha256 ?? view.bytes_sha256} | Frozen frame ${view.requested_view}. |`)
  const metadata = `# Figma Metadata: ${caseId}\n\nURL: ${figma?.source_url ?? '—'}\n\n## Frame Inventory\n\n${table('| filename | sha256 | observations |', frameRows)}\n\n## Trigger Gestures\n\n_no trigger gestures visible in supplied frames_\n`
  return Promise.all([file({ laneRoot, path: `qpo-phase1/confluence_design_${caseId}.md`, body: design }), file({ laneRoot, path: `qpo-phase1/design_contracts_${caseId}.md`, body: contracts }), file({ laneRoot, path: `qpo-phase1/figma_metadata_${caseId}.md`, body: metadata })])
}

/** Projects attested provider payloads into QPO's ordinary Phase-1 context contract. */
export const projectQpoPhase1Files = async ({ laneRoot, caseId, lane, laneContract, providers }) => {
  if (!laneRoot || !caseId || !providers) throw new Error('QPO Phase-1 projection requires lane root, case id, and providers')
  const base = [...await jiraFiles({ laneRoot, caseId, provider: providers.jira_catalog }), ...await githubFiles({ laneRoot, caseId, provider: providers.github_eligible_capture })]
  if (designEvidenceExcluded({ lane, laneContract })) return Object.freeze(base)
  return Object.freeze([...base, ...await designFiles({ laneRoot, caseId, providers })])
}

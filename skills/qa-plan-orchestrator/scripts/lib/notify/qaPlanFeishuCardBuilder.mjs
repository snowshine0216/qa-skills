import { buildCapabilityPendingReviewNoticeText } from '../capability/capabilityPendingReviewNotice.mjs'
import { formatWarnFindingsCardText } from './promotedWarnFindings.mjs'

const ARTIFACT_DESCRIPTIONS = {
  jira_issue: 'Full Jira detail + child issues',
  jira_related_issues: 'Linked parent and child issues',
  confluence_design: 'Confluence design specification',
  github_diff: 'GitHub code diff',
  github_traceability: 'GitHub traceability map',
  figma_metadata: 'Figma design metadata',
  deep_research_tavily: 'Tavily deep research synthesis',
  deep_research_confluence: 'Confluence deep research synthesis',
  supporting_issue_summary: 'Supporting issue context summary',
  supporting_issue_relation_map: 'Supporting issue relation map',
  knowledge_pack_summary: 'Knowledge pack summary',
  knowledge_pack_retrieval: 'Knowledge pack retrieval results',
  coverage_ledger: 'Coverage ledger candidates',
  final_plan_summary: 'Final QA plan summary',
}

// Pure: build artifact description from filename
export function describeArtifact(filename) {
  const name = filename.replace(/\.md$/, '').replace(/\.json$/, '')
  for (const [prefix, description] of Object.entries(ARTIFACT_DESCRIPTIONS)) {
    if (name.startsWith(prefix)) return description
  }
  return name
}

// Pure: determine if a context file is a primary source artifact
export function isPrimarySourceArtifact(filename) {
  const primaryPrefixes = [
    'jira_issue_',
    'jira_related_issues_',
    'confluence_design_',
    'github_diff_',
    'github_traceability_',
    'figma_metadata_',
    'deep_research_',
  ]
  return primaryPrefixes.some((prefix) => filename.startsWith(prefix))
}

// Item 5.5: a dedicated warning `div` element — never dependent on the
// footer note or any other element happening to mention it.
function buildPendingReviewElements(pendingReview, issueKey) {
  if (!pendingReview) return []
  return [
    { tag: 'hr' },
    { tag: 'div', text: { tag: 'lark_md', content: `⚠️ **Pending Capability Review**: ${buildCapabilityPendingReviewNoticeText(pendingReview, issueKey)}` } },
  ]
}

function buildWarnFindingsElements(warnFindings) {
  if (!Array.isArray(warnFindings) || warnFindings.length === 0) return []
  return [
    { tag: 'hr' },
    { tag: 'div', text: { tag: 'lark_md', content: formatWarnFindingsCardText(warnFindings) } },
  ]
}

function buildArtifactRows(artifacts) {
  return artifacts.map(({ path, description }) => ({
    tag: 'div',
    fields: [
      { is_short: true, text: { tag: 'lark_md', content: path } },
      { is_short: true, text: { tag: 'lark_md', content: description } },
    ],
  }))
}

function buildCoverageRows(coverageAreas) {
  return coverageAreas.map(({ area, priority }) => ({
    tag: 'div',
    fields: [
      { is_short: true, text: { tag: 'lark_md', content: area } },
      { is_short: true, text: { tag: 'lark_md', content: priority } },
    ],
  }))
}

function buildCardElements({ issueKey, featureTitle, parentKey, artifactRows, coverageRows, warnFindings, pendingReview, scenarioCount, topLevelCount, phasesTotal }) {
  return [
    { tag: 'div', text: { tag: 'lark_md', content: `✅ All ${phasesTotal} phases done. Here's the summary:` } },
    { tag: 'hr' },
    { tag: 'div', fields: [
      { is_short: false, text: { tag: 'lark_md', content: `**Feature**: ${featureTitle}` } },
    ]},
    { tag: 'div', fields: [
      { is_short: true, text: { tag: 'lark_md', content: `**Jira**: ${issueKey}` } },
      { is_short: true, text: { tag: 'lark_md', content: `**Parent**: ${parentKey || '—'}` } },
    ]},
    { tag: 'hr' },
    { tag: 'div', text: { tag: 'lark_md', content: `📁 **Artifacts saved**:` } },
    { tag: 'div', fields: [
      { is_short: true, text: { tag: 'lark_md', content: '**File**' } },
      { is_short: true, text: { tag: 'lark_md', content: '**Description**' } },
    ]},
    ...artifactRows,
    { tag: 'hr' },
    { tag: 'div', text: { tag: 'lark_md', content: `📋 **QA Plan Coverage**:` } },
    { tag: 'div', fields: [
      { is_short: true, text: { tag: 'lark_md', content: '**Area**' } },
      { is_short: true, text: { tag: 'lark_md', content: '**Priority**' } },
    ]},
    ...coverageRows,
    ...buildWarnFindingsElements(warnFindings),
    ...buildPendingReviewElements(pendingReview, issueKey),
    { tag: 'note', elements: [{ tag: 'plain_text', content: `~${scenarioCount} scenarios across ${topLevelCount} top-level categories` }] },
  ]
}

// Pure: build the Feishu interactive card JSON
export function buildQaPlanFeishuCard({
  issueKey,
  featureTitle,
  parentKey,
  artifacts,
  coverageAreas,
  scenarioCount,
  topLevelCount,
  phasesTotal = 7,
  pendingReview = null,
  warnFindings = [],
}) {
  return {
    header: {
      title: { tag: 'plain_text', content: `QA Plan Complete — ${issueKey}` },
      template: 'green',
    },
    elements: buildCardElements({
      issueKey,
      featureTitle,
      parentKey,
      artifactRows: buildArtifactRows(artifacts),
      coverageRows: buildCoverageRows(coverageAreas),
      warnFindings,
      pendingReview,
      scenarioCount,
      topLevelCount,
      phasesTotal,
    }),
  }
}

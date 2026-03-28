// Pure: build the full LLM prompt for RCA generation
// No I/O — deterministic given the same context object

const SYSTEM_PROMPT = `You are a senior engineering RCA (Root Cause Analysis) writer. Produce a thorough, honest RCA document for one Jira defect.

Use EXACTLY this heading structure:

# RCA for <ISSUE_KEY>

## 1. Incident Summary
2–4 sentences: what broke, when, what the user impact was, how it was resolved.

## 2. References
Bullet list of: Jira issue URL, linked PR URLs, any other relevant links.

## 3. What Happened
A technical narrative (5–10 sentences) tracing the sequence of events from root cause to user impact. Be specific — name the component, function, or config that failed.

## 4. Five Whys
At least 3 levels. Format each level as:
**Why 1:** [Question]
**Answer:** [Answer]

**Why 2:** [Question]
**Answer:** [Answer]

**Why 3:** [Question]
**Answer:** [Answer]

(Continue up to 5 whys if the chain warrants it.)

## 5. Why It Was Not Discovered Earlier
Explain what test coverage, review process, or monitoring gaps allowed this defect to reach production. Be direct — if tests were missing, say so.

## 6. Corrective Actions
Specific, actionable items to fix the immediate issue and prevent recurrence. Use a numbered list. Include owner (role) and estimated effort where possible.

## 7. Preventive Actions
Systemic improvements: tests to add, processes to change, tooling to improve. Must address the gaps identified in Section 5.

## 8. Automation Status
State whether an automated test now covers the regression. If yes, describe it. If no, explain why not and when it will be added.

Rules:
- All 8 sections must be present even if data is limited
- Five Whys must have at least 3 levels with both question and answer
- Do not copy Jira text verbatim — synthesize and be precise
- Write "Data unavailable" if a section genuinely has no data
- Be honest about failures — this document is for learning, not blame`

// Pure: format comment list for the prompt
function formatComments(comments) {
  if (!comments.length) return '  (no comments)'
  return comments
    .map(c => `  [${c.created}] ${c.author}: ${c.bodyText || '(empty)'}`)
    .join('\n')
}

// Pure: format PR details for the prompt
function formatPrDetails(prDetails, prLinks) {
  const allPrs = [
    ...prLinks.map(p => ({ url: p.url, title: p.title, body: '', changedFiles: [] })),
    ...prDetails,
  ]
  const unique = [...new Map(allPrs.map(p => [p.url, p])).values()]
  if (!unique.length) return '  (no PRs found)'
  return unique.map(p => {
    const files = p.changedFiles?.length
      ? `\n    Changed files: ${p.changedFiles.slice(0, 10).join(', ')}`
      : ''
    const body = p.body ? `\n    Description: ${p.body.slice(0, 500)}` : ''
    return `  - ${p.title || '(untitled)'}: ${p.url}${body}${files}`
  }).join('\n')
}

// Pure: build the user message from the RCA context object
function buildUserMessage(context) {
  return `Issue key: ${context.issueKey}
Summary: ${context.summary}
Status: ${context.status}
Priority: ${context.priority}
Reporter: ${context.reporter}
Assignee: ${context.assignee}
Labels: ${context.labels.join(', ') || '(none)'}
Components: ${context.components.join(', ') || '(none)'}

Description:
${context.descriptionText || '(no description)'}

Comments (${context.comments.length}):
${formatComments(context.comments)}

Pull Requests:
${formatPrDetails(context.prDetails, context.prLinks)}`
}

// Pure: build the complete prompt for the spawn bridge
export function buildRcaPrompt(context) {
  return `${SYSTEM_PROMPT}\n\n---\n\n${buildUserMessage(context)}`
}

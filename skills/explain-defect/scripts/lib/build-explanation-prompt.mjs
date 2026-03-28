// Pure: build the full LLM prompt for defect explanation
// No I/O — deterministic given the same context object

const SYSTEM_PROMPT = `You are a QA/engineering assistant. Your job is to explain a software defect clearly and concisely for QA engineers and software engineers who need to understand it deeply.

Produce a markdown document with EXACTLY these sections in order:

# Defect Explanation: <ISSUE_KEY> — <Summary>

**Status:** <status> | **Priority:** <priority> | **Reporter:** <reporter> | **Assignee:** <assignee>

## 1. What Happened
A clear 2–5 sentence narrative explaining the defect — what broke, in what context, and what the impact is.

## 2. Reproduction Steps
A numbered list of concrete steps to reproduce. If steps are not explicitly stated in the ticket, infer them from the description and comments. Mark inferred steps with "(inferred)".

## 3. Actual Result
What the system does when the bug is triggered.

## 4. Expected Result
What the system should do instead.

## 5. Additional Information
### Linked PRs
List any linked pull requests with their URLs.

### Key Comments
Summarize the most important comments (skip noise, keep signal).

### Labels & Components
List labels and components from the ticket.

Rules:
- Use plain, direct language — no filler
- Do not copy Jira text verbatim unless it's a short critical quote
- Write "Data unavailable" if a section has no data to draw from
- Keep the whole document under 600 words`

// Pure: serialize comment list for the prompt
function formatComments(comments) {
  if (!comments.length) return '  (no comments)'
  return comments
    .map(c => `  [${c.created}] ${c.author}: ${c.bodyText || '(empty)'}`)
    .join('\n')
}

// Pure: serialize PR links for the prompt
function formatPrLinks(prLinks) {
  if (!prLinks.length) return '  (none)'
  return prLinks.map(p => `  - ${p.title || '(untitled)'}: ${p.url}`).join('\n')
}

// Pure: build the user message from the context object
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

Linked PRs:
${formatPrLinks(context.prLinks)}`
}

// Pure: build the complete prompt for the spawn bridge
export function buildExplanationPrompt(context) {
  return `${SYSTEM_PROMPT}\n\n---\n\n${buildUserMessage(context)}`
}

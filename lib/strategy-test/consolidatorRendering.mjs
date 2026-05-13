// lib/strategy-test/consolidatorRendering.mjs
import { basename } from 'node:path'

export function humanizeBasename(fragment) {
  const base = basename(fragment).replace(/\.md$/, '')
  return base.replace(/[-_]/g, ' ')
}

export function renderSnippetFragment(finding) {
  return [
    `## ${finding.finding}`,
    '',
    '```text',
    finding.snippet,
    '```',
    '',
    `Why: ${finding.why}`,
    `Evidence: ${finding.evidence}`,
    '',
  ].join('\n')
}

export function renderScaffold({ finding, parentReadmeExists }) {
  const humanName = humanizeBasename(finding.proposed_destination)
  const relatedLine = parentReadmeExists
    ? '**Related:** [./README.md](./README.md)'
    : '**Related:**'
  return [
    `**Purpose:** Durable notes for ${humanName} on ${finding.surface}.`,
    relatedLine,
    '',
    '',
  ].join('\n') + renderSnippetFragment(finding)
}

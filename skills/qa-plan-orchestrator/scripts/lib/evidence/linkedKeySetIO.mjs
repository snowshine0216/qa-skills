// The I/O edge for the linked-key set. The parse is pure and lives in
// evidence/linkedKeySet.mjs.
//
// Read at PROMPT-BUILD time, which is the only moment the true key set exists:
// the Jira leg has already written `jira_related_issues_<KEY>.md`, and the
// GitHub leg has not yet chosen what to search for. Reading it here is also
// what makes check 3.3 possible — the rendered prompt itself names the keys, so
// a coverage gap is visible in the prompt rather than only in the output.
//
// Degrades to the feature key alone, never throws. A missing or unreadable
// related-issues artifact is a real state (the jira family was not requested,
// or its leg failed); halting the github leg over it would trade a narrowed
// search for no search at all. The narrowing is visible: the rendered prompt
// says which keys it resolved, and the `## Keys Searched` table records the
// source each key came from.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { extractLinkedKeys } from './linkedKeySet.mjs'

/**
 * I/O: every Jira key the GitHub change search must cover, from this run's own
 * Jira artifact. Always leads with `featureId`.
 */
export async function readLinkedKeys({ featureId, runDir }) {
  const path = join(runDir, 'context', `jira_related_issues_${featureId}.md`)
  try {
    return extractLinkedKeys(await readFile(path, 'utf8'), featureId)
  } catch {
    return extractLinkedKeys('', featureId)
  }
}

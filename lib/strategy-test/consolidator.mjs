// lib/strategy-test/consolidator.mjs
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { evaluateFinding, fingerprint, scrubRunId } from './findingPromotion.mjs'
import { resolveDestinationPath } from './runnerPaths.mjs'
import { renderScaffold, renderSnippetFragment, humanizeBasename } from './consolidatorRendering.mjs'
import { computeInsertionIndex, insertSectionAtIndex } from './insertionAnchor.mjs'
import { upsertTopicMapEntry, classifyTopicMapSection } from './topicMap.mjs'
import { updateRelatedInContent } from './relatedLinks.mjs'

const FINDINGS_FILE = 'findings.jsonl'
const SKILL_MD_PATH = 'skills/strategy-test/SKILL.md'

export async function readFindings(runDir) {
  let raw
  try { raw = await readFile(join(runDir, FINDINGS_FILE), 'utf8') }
  catch (error) { if (error.code === 'ENOENT') return []; throw error }
  const out = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    try { out.push(JSON.parse(line)) } catch { /* skip malformed */ }
  }
  return out
}

export function groupAndSort(findings) {
  const groups = {}
  for (const f of findings) {
    const dest = f.proposed_destination
    if (!groups[dest]) groups[dest] = []
    groups[dest].push(f)
  }
  const sortedKeys = [...Object.keys(groups)].sort()
  const out = {}
  for (const key of sortedKeys) {
    out[key] = [...groups[key]].sort((a, b) => {
      if (a.captured_at < b.captured_at) return -1
      if (a.captured_at > b.captured_at) return 1
      const fpA = fingerprint(a)
      const fpB = fingerprint(b)
      if (fpA < fpB) return -1
      if (fpA > fpB) return 1
      return 0
    })
  }
  return out
}

async function readDestinationContent(repoRoot, fragment) {
  const absPath = join(repoRoot, resolveDestinationPath(fragment))
  try { return await readFile(absPath, 'utf8') }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
}

async function parentReadmeExistsFor(repoRoot, fragment) {
  const parts = fragment.split('/')
  if (parts.length < 2) return false
  parts.pop()
  const parentReadme = `${parts.join('/')}/README.md`
  try { await readFile(join(repoRoot, resolveDestinationPath(parentReadme)), 'utf8'); return true }
  catch { return false }
}

function dedupeWithinDestination(findings) {
  const seen = new Set()
  const kept = []
  const dropped = []
  for (const f of findings) {
    const fp = fingerprint(f)
    if (seen.has(fp)) { dropped.push(f); continue }
    seen.add(fp)
    kept.push(f)
  }
  return { kept, dropped }
}

function buildMergedContent(existing, fragment, fragmentsToAdd, parentReadmeExists) {
  if (existing === null) {
    const scaffold = renderScaffold({ finding: { ...fragmentsToAdd[0].finding, proposed_destination: fragment }, parentReadmeExists })
    const extra = fragmentsToAdd.slice(1).map((f) => renderSnippetFragment(f.finding)).join('\n')
    return scaffold + (extra ? `\n${extra}` : '')
  }
  let content = existing
  for (const { finding } of fragmentsToAdd) {
    const idx = computeInsertionIndex(content)
    content = insertSectionAtIndex(content, idx, renderSnippetFragment(finding))
  }
  return content
}

export async function planConsolidation({ runDir, repoRoot, runId }) {
  // Scrub the one-off run_id BEFORE anything reads the text, so dedupe, the durable
  // gate, and the rendered doc all see the same scrubbed content. The durable rule —
  // "a promoted doc carries no one-off identifier" — is therefore satisfied by the text
  // itself rather than waived: scrubRunId strips only the identifier, so secrets, UUIDs
  // and the type allowlist still reject exactly what they rejected before.
  //
  // Without this, evidence was the trap: executors are told to cite it, citations name
  // the run, and the gate reads `evidence` — so a durable claim was discarded for a
  // run-scoped footnote (BCIN-8337: 139 of 147 findings dropped, 123 of them
  // durable-claim-only). Scrubbing before the gate rather than relaxing the gate keeps
  // the invariant and recovers the knowledge.
  const findings = (await readFindings(runDir)).map((finding) => scrubRunId(finding, runId))
  const grouped = groupAndSort(findings)
  const writes = []
  const deletionsOut = []
  const promoted = []
  const skipped = []
  const promotedFindingIds = []
  const skippedFindings = []
  let touchedTopicMap = false
  let skillMdContent = null
  const pendingParentContent = new Map()

  for (const [fragment, group] of Object.entries(grouped)) {
    const destinationContent = await readDestinationContent(repoRoot, fragment)
    const parentReadmeExists = await parentReadmeExistsFor(repoRoot, fragment)
    const { kept, dropped } = dedupeWithinDestination(group)
    for (const duplicate of dropped) {
      skipped.push({
        destination: resolveDestinationPath(fragment),
        reason: 'collapsed_duplicate',
        finding_fingerprint: fingerprint(duplicate),
      })
      skippedFindings.push({ finding_id: duplicate.finding_id, reason: 'collapsed_duplicate' })
    }
    const promotable = []
    for (const finding of kept) {
      const result = evaluateFinding({ finding, runId, destinationContent })
      if (result.promotable) {
        promotable.push({ finding })
      } else {
        skipped.push({
          destination: resolveDestinationPath(fragment),
          reason: result.reason,
        })
        skippedFindings.push({ finding_id: finding.finding_id, reason: result.reason })
      }
    }
    if (promotable.length === 0) continue

    const action = destinationContent === null ? 'created' : 'updated'
    const merged = buildMergedContent(destinationContent, fragment, promotable, parentReadmeExists)
    const finalPath = resolveDestinationPath(fragment)

    writes.push({ path: finalPath, content: merged, action })
    promoted.push({ destination: finalPath, action })
    for (const { finding } of promotable) {
      promotedFindingIds.push(finding.finding_id)
    }

    if (action === 'created' && parentReadmeExists) {
      const parentFragment = `${fragment.split('/').slice(0, -1).join('/')}/README.md`
      const parentPath = resolveDestinationPath(parentFragment)
      const parentAbs = join(repoRoot, parentPath)
      const baseContent = pendingParentContent.has(parentPath)
        ? pendingParentContent.get(parentPath)
        : await readFile(parentAbs, 'utf8')
      const childToken = `./${fragment.split('/').pop()}`
      const updatedParent = updateRelatedInContent(baseContent, [childToken])
      if (updatedParent !== baseContent) {
        pendingParentContent.set(parentPath, updatedParent)
        const existingWriteIdx = writes.findIndex((w) => w.path === parentPath)
        if (existingWriteIdx >= 0) {
          writes[existingWriteIdx] = { path: parentPath, content: updatedParent, action: 'updated' }
        } else {
          writes.push({ path: parentPath, content: updatedParent, action: 'updated' })
          promoted.push({ destination: parentPath, action: 'updated' })
        }
      }
    }

    if (action === 'created' && classifyTopicMapSection(fragment)) {
      if (skillMdContent === null) {
        skillMdContent = await readFile(join(repoRoot, SKILL_MD_PATH), 'utf8')
      }
      skillMdContent = upsertTopicMapEntry(skillMdContent, {
        fragment,
        summary: humanizeBasename(fragment),
      })
      touchedTopicMap = true
    }
  }

  if (touchedTopicMap && skillMdContent !== null) {
    writes.push({ path: SKILL_MD_PATH, content: skillMdContent, action: 'updated' })
    promoted.push({ destination: SKILL_MD_PATH, action: 'updated' })
  }

  return {
    writes,
    deletions: deletionsOut,
    promotedFindings: promotedFindingIds,
    skippedFindings,
    consolidationReport: {
      conflict_type: 'none',
      promoted,
      skipped,
      blocked_files: [],
    },
  }
}

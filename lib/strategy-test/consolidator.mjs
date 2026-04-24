// lib/strategy-test/consolidator.mjs
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { evaluateFinding, fingerprint } from './findingPromotion.mjs'
import { resolveDestinationPath } from './runnerPaths.mjs'
import { renderScaffold, renderSnippetFragment, humanizeBasename } from './consolidatorRendering.mjs'
import { computeInsertionIndex, insertSectionAtIndex } from './insertionAnchor.mjs'
import { upsertTopicMapEntry, classifyTopicMapSection, updateTopicMapPathForGrowth } from './topicMap.mjs'
import { shouldPromoteToFolder, planTopicGrowth } from './topicGrowth.mjs'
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
  const findings = await readFindings(runDir)
  const grouped = groupAndSort(findings)
  const writes = []
  const deletionsOut = []
  const promoted = []
  const skipped = []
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
      }
    }
    if (promotable.length === 0) continue

    const action = destinationContent === null ? 'created' : 'updated'
    const merged = buildMergedContent(destinationContent, fragment, promotable, parentReadmeExists)

    let growthApplied = false
    let finalFragment = fragment
    let finalPath = resolveDestinationPath(fragment)
    let finalContent = merged

    if (destinationContent !== null && shouldPromoteToFolder({ mergedContent: merged })) {
      const growthPlan = planTopicGrowth({ fragment })
      finalFragment = growthPlan.newReadmeFragment
      finalPath = resolveDestinationPath(growthPlan.newReadmeFragment)
      finalContent = merged
      deletionsOut.push(resolveDestinationPath(fragment))
      growthApplied = true
      if (skillMdContent === null) {
        skillMdContent = await readFile(join(repoRoot, SKILL_MD_PATH), 'utf8')
      }
      skillMdContent = updateTopicMapPathForGrowth(skillMdContent, {
        oldFragment: fragment,
        newFragment: growthPlan.newFolderFragment,
      })
      touchedTopicMap = true
    }

    writes.push({ path: finalPath, content: finalContent, action: growthApplied ? 'folder_promoted' : action })
    promoted.push({
      destination: growthApplied ? resolveDestinationPath(fragment) : finalPath,
      action: growthApplied ? 'folder_promoted' : action,
    })

    if (action === 'created' && !growthApplied && parentReadmeExists) {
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

    if (action === 'created' && !growthApplied && classifyTopicMapSection(fragment)) {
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
    consolidationReport: {
      conflict_type: 'none',
      promoted,
      skipped,
      blocked_files: [],
    },
  }
}

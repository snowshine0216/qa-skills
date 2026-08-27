import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { evaluateFinding, fingerprint, scrubRunId } from './findingPromotion.mjs'
import { resolveStaleCorrections, staleReviewOf, staleSkipEntries } from './staleCorrections.mjs'
import { resolveDestinationPath } from './runnerPaths.mjs'
import { renderScaffold, renderSnippetFragment, humanizeBasename } from './consolidatorRendering.mjs'
import { computeInsertionIndex, insertSectionAtIndex } from './insertionAnchor.mjs'
import { upsertTopicMapEntry, classifyTopicMapSection } from './topicMap.mjs'
import { planDestinationGroup, planParentLink, applyParentLink } from './consolidatorPlanning.mjs'
import { forcePromotionClass } from './forcePromotion.mjs'
import { readHeadFile } from './gitStaging.mjs'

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
function buildMergedContent(existing, fragment, fragmentsToAdd, parentReadmeExists) {
  const renderable = fragmentsToAdd.filter(({ render = true }) => render)
  if (renderable.length === 0) return existing ?? ''
  if (existing === null) {
    const scaffold = renderScaffold({ finding: { ...renderable[0].finding, proposed_destination: fragment }, parentReadmeExists })
    const extra = renderable.slice(1).map((f) => renderSnippetFragment(f.finding)).join('\n')
    return scaffold + (extra ? `\n${extra}` : '')
  }
  let content = existing
  for (const { finding } of renderable) {
    const idx = computeInsertionIndex(content)
    content = insertSectionAtIndex(content, idx, renderSnippetFragment(finding))
  }
  return content
}
function newAccumulator(stale) {
  return {
    writes: [], promoted: [], skipped: [],
    promotedFindingIds: [], skippedFindings: [...staleSkipEntries(stale)],
    forcePromoted: [],
    pendingParentContent: new Map(), skillMdContent: null, touchedTopicMap: false,
  }
}
function withDestinationWrite(acc, { finalPath, content, action, promotable }) {
  const forcePromoted = promotable
    .filter(({ forcePromotionClass: promotionClass }) => promotionClass !== null)
    .map(({ finding, forcePromotionClass: promotionClass }) => ({
      finding_id: finding.finding_id,
      class: promotionClass,
      destination: finalPath,
    }))
  return {
    ...acc,
    writes: [...acc.writes, { path: finalPath, content, action }],
    promoted: [...acc.promoted, { destination: finalPath, action }],
    promotedFindingIds: [
      ...acc.promotedFindingIds,
      ...promotable.map(({ finding }) => finding.finding_id),
    ],
    forcePromoted: [...acc.forcePromoted, ...forcePromoted],
  }
}
// Fold the Topic Map entry for a newly created doc into the in-memory SKILL.md, reading
// it at most once per run.
async function withTopicMapEntry(acc, repoRoot, fragment) {
  const baseContent = acc.skillMdContent ?? await readFile(join(repoRoot, SKILL_MD_PATH), 'utf8')
  const skillMdContent = upsertTopicMapEntry(baseContent, {
    fragment, summary: humanizeBasename(fragment),
  })
  return { ...acc, skillMdContent, touchedTopicMap: true }
}
// One destination: plan it, record its skips, and — if anything survived the gates —
// queue its write plus any parent-README link and Topic Map entry it implies.
async function consolidateDestination(acc, { fragment, group, repoRoot, runId }) {
  const destinationContent = await readDestinationContent(repoRoot, fragment)
  const finalPath = resolveDestinationPath(fragment)
  const headDestinationContent = group.some((finding) => !finding.promoted_at && forcePromotionClass(finding) !== null)
    ? await readHeadFile({ cwd: repoRoot, path: finalPath })
    : null
  const parentReadmeExists = await parentReadmeExistsFor(repoRoot, fragment)
  const plan = planDestinationGroup(group, {
    runId, destinationContent, headDestinationContent, fragment,
  })
  let next = {
    ...acc,
    skipped: [...acc.skipped, ...plan.skipped],
    skippedFindings: [...acc.skippedFindings, ...plan.skippedFindings],
  }
  if (plan.promotable.length === 0) return next

  const action = destinationContent === null ? 'created' : 'updated'
  next = withDestinationWrite(next, {
    finalPath,
    content: buildMergedContent(destinationContent, fragment, plan.promotable, parentReadmeExists),
    action,
    promotable: plan.promotable,
  })
  if (action !== 'created') return next

  if (parentReadmeExists) {
    const link = await planParentLink(repoRoot, fragment, next.pendingParentContent)
    if (link) {
      const linked = applyParentLink(next.writes, next.promoted, link)
      next = {
        ...next,
        ...linked,
        pendingParentContent: new Map([
          ...next.pendingParentContent,
          [link.parentPath, link.updatedParent],
        ]),
      }
    }
  }
  return classifyTopicMapSection(fragment)
    ? withTopicMapEntry(next, repoRoot, fragment)
    : next
}
function withTopicMapWrite(acc) {
  if (!acc.touchedTopicMap || acc.skillMdContent === null) return acc
  return {
    ...acc,
    writes: [
      ...acc.writes,
      { path: SKILL_MD_PATH, content: acc.skillMdContent, action: 'updated' },
    ],
    promoted: [...acc.promoted, { destination: SKILL_MD_PATH, action: 'updated' }],
  }
}

export async function planConsolidation({ runDir, repoRoot, runId }) {
  // Scrub the one-off run_id BEFORE anything reads the text, so dedupe, the durable
  // gate, and the rendered doc all see the same scrubbed content — the rule is satisfied
  // by the text itself rather than waived. Full rationale: scrubRunId in findingPromotion.
  const findings = (await readFindings(runDir)).map((finding) => scrubRunId(finding, runId))
  // Then resolve stale corrections BEFORE grouping: a claim a later observation has
  // contradicted must never reach the durable gate at all, since that gate judges each
  // finding alone and cannot see that the run itself already disproved it.
  const stale = resolveStaleCorrections(findings)
  let acc = newAccumulator(stale)

  for (const [fragment, group] of Object.entries(groupAndSort(stale.candidates))) {
    acc = await consolidateDestination(acc, { fragment, group, repoRoot, runId })
  }
  acc = withTopicMapWrite(acc)

  return {
    writes: acc.writes,
    deletions: [],
    promotedFindings: acc.promotedFindingIds,
    forcePromoted: acc.forcePromoted,
    skippedFindings: acc.skippedFindings,
    staleReview: staleReviewOf(stale),
    consolidationReport: {
      conflict_type: 'none',
      promoted: acc.promoted,
      skipped: acc.skipped,
      blocked_files: [],
    },
  }
}

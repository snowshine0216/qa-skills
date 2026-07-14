// Sibling-plan lane (D5, spec §13-14): phase-1 LOCAL fetch of sibling QA plans from
// the 0_Feature Confluence index. Pure selection separated from the confluence I/O
// edge; the fetch outcome is ALWAYS recorded in context/sibling_plans_<KEY>/_fetch.json
// (even empty/unreachable), so item 002's source_accounting has data to validate.
// CONTEXT.md "Sibling-plan lane".
import { access, mkdir, readdir, readFile, rename, rm, rmdir, writeFile } from 'node:fs/promises'
import { join, dirname, basename } from 'node:path'
import { spawnSync } from 'node:child_process'

// Pure (Fix round 1, Finding 2): the 0_Feature index's DIRECT children are
// month folders, not plan pages — the real "F#####:" QA-plan pages live ONE
// LEVEL DEEPER (live-verified against the installed confluence-cli). `monthFolders`
// is therefore a two-level structure: `[{ folder: {id, title}, pages: [{id, title}] }]`,
// one entry per month folder. Sort is newest-first by MONTH-FOLDER NAME
// descending (the CLI's `children --format json` output carries no
// `lastModified` field at any depth, verified against confluence-cli's source
// — a per-page date sort was always a no-op), then original page order within
// a folder (Array.prototype.sort is stable). matchTerms filters page titles;
// empty matchTerms -> [] (nothing to match).
export function selectSiblingPlans(monthFolders, { matchTerms = [], cap = 5 } = {}) {
  const terms = matchTerms.filter(Boolean).map((t) => t.toLowerCase())
  if (terms.length === 0) return []
  const folders = [...(Array.isArray(monthFolders) ? monthFolders : [])]
    .sort((a, b) => String(b?.folder?.title || '').localeCompare(String(a?.folder?.title || '')))
  return folders
    .flatMap((f) => (Array.isArray(f?.pages) ? f.pages : []))
    .filter((p) => terms.some((t) => String(p?.title || '').toLowerCase().includes(t)))
    .slice(0, cap)
}

// Fix round 2, Finding 5: bound the worst-case sequential per-folder shells —
// a years-old index must not trigger dozens of scans. Newest 12 by folder
// title descending (month-named folders sort chronologically as strings).
const MONTH_FOLDER_SCAN_CAP = 12

// Pure: newest-first month-folder selection, capped. Non-array -> [].
export function newestMonthFolders(folders, cap = MONTH_FOLDER_SCAN_CAP) {
  return [...(Array.isArray(folders) ? folders : [])]
    .sort((a, b) => String(b?.title || '').localeCompare(String(a?.title || '')))
    .slice(0, cap)
}

// I/O edge: two-level traversal — list the index's month folders, then list
// each folder's children (the actual plan pages), reusing the SAME
// single-level `deps.listChildren` primitive at both depths rather than
// depending on the CLI's -r/--max-depth output shape (which mixes all depths
// into one flat list with no folder-name grouping and no lastModified field).
//
// Fix round 2, Finding 5: one failed per-folder scan must not discard the
// already-listed folders — each folder scan gets its own try/catch, the
// failure is recorded per-folder (surfaced as failedFolders[] in the
// manifest), and the traversal continues with the rest. Only an index-level
// failure still throws (caught by the caller as outcome 'unreachable').
async function fetchMonthFolders(indexPageId, deps) {
  const folders = await deps.listChildren(indexPageId)
  const monthFolders = []
  const failedFolders = []
  for (const folder of newestMonthFolders(folders)) {
    try {
      const pages = await deps.listChildren(folder.id)
      monthFolders.push({ folder, pages: Array.isArray(pages) ? pages : [] })
    } catch (err) {
      failedFolders.push({ id: folder.id, title: folder.title, reason: String(err?.message || err) })
      console.warn(`[phase1] sibling month-folder scan failed for ${folder.id} (${folder.title}): ${err?.message || err}`)
    }
  }
  return { monthFolders, failedFolders }
}

// Fix round 1, Finding 7: the manifest write must never throw INTO the
// caller — a write failure here previously escaped fetchSiblingPlans
// entirely, landing in the phase-1 call site's generic catch, which logs the
// same "sibling-plan fetch skipped" line for BOTH "no siblings" and "fetch
// infra broken". Warn loudly (console.error, not warn) and still return the
// in-memory manifest so the caller's outcome log stays meaningful even when
// nothing was persisted to disk.
async function writeManifest(outDir, manifest) {
  try {
    await writeFile(join(outDir, '_fetch.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  } catch (err) {
    console.error(`[phase1] sibling-plan manifest WRITE FAILED for ${outDir}: ${err?.message || err} (outcome was '${manifest.outcome}', not persisted to disk)`)
  }
  return manifest
}

// Fix round 1, Finding 5: raises the descriptive error a spawnSync timeout
// (or any other spawn-level failure, e.g. ENOENT) produces — distinct from a
// non-zero CLI exit, which is handled separately by each caller. Corp-proxy
// hangs on `confluence` are a documented pattern (reference_confluence_cli_hosts.md);
// without an explicit timeout, spawnSync blocks forever and never reaches a catch.
function raiseSpawnError(res, label) {
  const isTimeout = res.error.code === 'ETIMEDOUT' || res.signal === 'SIGTERM'
  throw new Error(isTimeout ? `${label} timed out (spawnSync ETIMEDOUT)` : (res.error.message || String(res.error)))
}

// Default I/O deps — shell the real `confluence` CLI (confluence-cli: `children
// --format json` emits {pageId, childCount, children[]}; an empty index prints a
// non-JSON "No child pages found." at exit 0). `spawnSyncFn`/`timeoutMs` are
// injectable so the timeout branch is unit-testable without shelling a real
// (possibly hanging) CLI — the true system boundary is spawnSync itself.
export function buildDefaultDeps({ spawnSyncFn = spawnSync, timeoutMs = 60_000 } = {}) {
  return {
    listChildren: async (indexPageId) => {
      const res = spawnSyncFn('confluence', ['children', String(indexPageId), '--format', 'json'], { encoding: 'utf8', timeout: timeoutMs })
      if (res.error) raiseSpawnError(res, `confluence children ${indexPageId}`)
      if (res.status !== 0) throw new Error(res.stderr || `confluence children exited ${res.status}`)
      const stdout = String(res.stdout || '').trim()
      if (!stdout || /No child pages found/i.test(stdout)) return []
      const parsed = JSON.parse(stdout)
      return Array.isArray(parsed) ? parsed : (parsed.results || parsed.children || [])
    },
    exportPage: async (id, outPath) => {
      const res = spawnSyncFn(
        'confluence',
        ['export', String(id), '--dest', dirname(outPath), '--file', basename(outPath), '--skip-attachments'],
        { encoding: 'utf8', timeout: timeoutMs },
      )
      if (res.error) raiseSpawnError(res, `confluence export ${id}`)
      if (res.status !== 0) throw new Error(res.stderr || `confluence export exited ${res.status}`)
    },
  }
}

const defaultDeps = buildDefaultDeps()

// I/O edge (Fix round 1, Finding 9): a manifest already on disk means phase 1
// already ran the sibling fetch for this run dir — degrades to null (never
// throws) so a missing/malformed manifest is treated as "not fetched yet".
async function readExistingManifest(manifestPath) {
  try {
    return JSON.parse(await readFile(manifestPath, 'utf8'))
  } catch {
    return null
  }
}

// Fix round 4, Finding 2: the real confluence CLI lands the export NESTED
// (<outDir>/<page-title>/<id>.md) while everything downstream assumes flat
// <id>.md (the manifest's exported ids, the partial-cleanup rm, the
// resolver's "read every *.md in this dir" contract). These helpers locate
// the written <id>.md one level deep, move it flat, and remove the emptied
// subdir; the residue cleaner also sweeps nested partials on failure.
async function pathExists(p) {
  try { await access(p); return true } catch { return false }
}

async function findNestedPageFile(outDir, id) {
  let entries = []
  try { entries = await readdir(outDir, { withFileTypes: true }) } catch { return null }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const dir = join(outDir, entry.name)
    if (await pathExists(join(dir, `${id}.md`))) return { dir, file: join(dir, `${id}.md`) }
  }
  return null
}

// Returns true when a flat <outDir>/<id>.md exists after normalization —
// false means the export wrote nothing findable (flat or nested).
async function normalizeExportedPage(outDir, id) {
  const flat = join(outDir, `${id}.md`)
  if (await pathExists(flat)) return true
  const nested = await findNestedPageFile(outDir, id)
  if (!nested) return false
  await rename(nested.file, flat)
  await rmdir(nested.dir).catch(() => {}) // remove ONLY the emptied subdir; non-empty is left alone
  return true
}

// Best-effort removal of a failed export's residue, flat AND nested.
async function removeExportResidue(outDir, id) {
  await rm(join(outDir, `${id}.md`), { force: true }).catch(() => {})
  const nested = await findNestedPageFile(outDir, id)
  if (!nested) return
  await rm(nested.file, { force: true }).catch(() => {})
  await rmdir(nested.dir).catch(() => {})
}

// I/O edge: fetch + select + export + record. Never throws — every failure lands in
// the manifest so the outcome is observable (criterion 19).
//
// Idempotent across --resume cycles (Finding 9): phase 1 can re-run multiple
// times within one orchestrator run (e.g. after an unrelated HALT_* elsewhere
// resumes the whole pipeline) — a COMPLETED manifest already on disk skips
// re-fetching (no re-shelling confluence, no re-exporting) unless
// FQPO_FORCE_SIBLING_FETCH is set. Fix round 2, Finding 3: only
// 'used'/'empty' count as completed — an 'unreachable' manifest is a
// transient-failure record, and skipping on it made one confluence outage
// permanently sticky for the whole run dir; it retries on the next invocation.
export async function fetchSiblingPlans({ featureId, runDir, matchTerms = [], indexPageId = '4895441192', cap = 5, deps = defaultDeps, env = process.env }) {
  const outDir = join(runDir, 'context', `sibling_plans_${featureId}`)
  const manifestPath = join(outDir, '_fetch.json')

  if (!env.FQPO_FORCE_SIBLING_FETCH) {
    const existing = await readExistingManifest(manifestPath)
    if (existing && (existing.outcome === 'used' || existing.outcome === 'empty')) return existing
  }

  // Fix round 1, Finding 7: mkdir failing here (e.g. a path collision, a
  // read-only filesystem) previously threw straight out of fetchSiblingPlans.
  try {
    await mkdir(outDir, { recursive: true })
  } catch (err) {
    console.error(`[phase1] sibling-plan output directory could not be created (${outDir}): ${err?.message || err}`)
    return { outcome: 'unreachable', reason: `could not create output directory: ${err?.message || err}`, filter: matchTerms, selected: [], exported: [], failed: [], failedFolders: [], count: 0 }
  }
  let traversal
  try {
    traversal = await fetchMonthFolders(indexPageId, deps)
  } catch (err) {
    return writeManifest(outDir, { outcome: 'unreachable', reason: String(err?.message || err), filter: matchTerms, failedFolders: [], count: 0 })
  }
  const { monthFolders, failedFolders } = traversal
  // Fix round 2, Finding 5: folders existed but EVERY per-folder scan failed —
  // the lane is effectively unreachable, with each failure named per-folder.
  if (monthFolders.length === 0 && failedFolders.length > 0) {
    return writeManifest(outDir, { outcome: 'unreachable', reason: 'all month-folder scans failed', filter: matchTerms, selected: [], exported: [], failed: [], failedFolders, count: 0 })
  }
  const selected = selectSiblingPlans(monthFolders, { matchTerms, cap })
  if (selected.length === 0) {
    return writeManifest(outDir, { outcome: 'empty', filter: matchTerms, selected: [], exported: [], failed: [], failedFolders, count: 0 })
  }
  // Fix round 1, Finding 6: record EVERY export outcome, not just successes —
  // a prior {outcome:'used', count:2} after 3-of-5 exports failed looked
  // identical to a clean run. `selected` is every page attempted, `exported`
  // the ones that actually landed on disk, `failed` names the rest + why.
  const exported = []
  const failed = []
  for (const plan of selected) {
    const pagePath = join(outDir, `${plan.id}.md`)
    try {
      await deps.exportPage(plan.id, pagePath)
      // Fix round 4, Finding 2: the real CLI writes <page-title>/<id>.md —
      // normalize to the flat path the manifest and the resolver contract
      // assume. A "successful" export with no findable file is a failure.
      if (await normalizeExportedPage(outDir, plan.id)) {
        exported.push(plan.id)
      } else {
        failed.push({ id: plan.id, reason: `export reported success but no ${plan.id}.md found (flat or nested)` })
        console.warn(`[phase1] sibling export for ${plan.id} wrote no ${plan.id}.md (flat or nested) — recorded as failed`)
      }
    } catch (err) {
      failed.push({ id: plan.id, reason: String(err?.message || err) })
      console.warn(`[phase1] sibling export failed for ${plan.id}: ${err?.message || err}`)
      // Fix round 2, Finding 4 (+ round 4, Finding 2: nested residue too): a
      // failed export (incl. a timeout mid-write) can leave a TRUNCATED
      // <id>.md behind, flat OR nested — the resolver's contract is "read
      // every *.md in this dir", so partial residue would be consumed as a
      // complete sibling plan. Best-effort delete; the failure itself stays
      // recorded in failed[] above.
      try {
        await removeExportResidue(outDir, plan.id)
      } catch (rmErr) {
        console.warn(`[phase1] could not remove partial sibling export for ${plan.id}: ${rmErr?.message || rmErr}`)
      }
    }
  }
  return writeManifest(outDir, {
    outcome: exported.length ? 'used' : 'unreachable',
    filter: matchTerms,
    selected: selected.map((p) => p.id),
    exported,
    failed,
    failedFolders,
    count: exported.length,
    reason: exported.length ? undefined : 'all exports failed',
  })
}

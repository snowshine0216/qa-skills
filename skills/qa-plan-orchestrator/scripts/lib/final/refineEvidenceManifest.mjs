// Batch-8 extraction from runPhase.mjs (runPhase7 finalization service): the
// refine-evidence-manifest builder + its capability-lifecycle hash entry.
// Moved verbatim, no behavior change. refine.mjs dynamically imports
// buildRefineEvidenceManifest from here directly (batch 9 repointed this off
// runPhase.mjs's former re-export facade, which also eliminated the
// refine.mjs -> runPhase.mjs reverse dependency).
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { buildEvidenceManifest } from '../refine/evidenceManifest.mjs'

// I/O: refine-evidence-manifest (spec §5 step 6) — hashes of every context/
// file plus coverage_spine.json, delegated to Task 5.2's pure
// buildEvidenceManifest for the actual hashing so both callers (this phase-7
// write and the future --refine comparison) share one hash primitive.
// qa_plan_final.md is deliberately excluded — the hand-edited baseline is
// never evidence (spec §5).
//
// Hardening (Task 5.2, fixing a Task 4.6 reviewer finding — progress.md):
// reads RAW BYTES (no 'utf8' decode) since figma capture outputs and other
// evidence may be binary — a utf8 round-trip would silently corrupt the hash
// for non-utf8 content. Also guards non-file entries: readdir's
// { withFileTypes: true } + an isFile() check skips subdirectories instead
// of crashing on EISDIR from a bare readFile.
//
// Hardening (Task 5.2 review, round 1): Dirent.isFile() is also false for
// symlinks even when they resolve to a regular file, so a symlinked
// evidence file would previously be dropped from the manifest with the same
// silent skip as a directory — a change to only that file would then yield
// a FALSE REFINE_NOOP. Directories remain the guard's intended silent case;
// any other non-file entry (symlinks) now logs a console.warn instead.
//
// Hardening (P1c pre-landing finding): the readdir catch used to blanket-swallow
// EVERY error (`.catch(() => [])`), treating an unreadable context/ dir (EACCES)
// identically to an absent one (ENOENT) — both silently produced an empty evidence
// set, and an unreadable-but-populated context/ would false-REFINE_NOOP (--refine
// believes nothing changed and leaves the baseline untouched). ENOENT (context/
// genuinely does not exist yet) still resolves to [] silently; any other error is
// loud (console.warn) AND rethrown — runRefine's main guard already surfaces a
// thrown error visibly with a non-zero exit, so propagating here trades a silent
// false-negative for a visible, actionable failure.
// `extraHashes` (revision 25) carries non-file evidence into the SAME hash set
// the refine no-op compares — today the capability lifecycle fingerprint
// (decision + association + article bytes/status). Without it, a draft
// promotion or demotion changes nothing under context/ and --refine would
// silently REFINE_NOOP straight past a real trust-state change.
export async function buildRefineEvidenceManifest(runDir, extraHashes = {}) {
  const contextDir = join(runDir, 'context')
  const contextEntries = await readdir(contextDir, { withFileTypes: true }).catch((err) => {
    if (err && err.code === 'ENOENT') return []
    console.warn(`evidence manifest: failed to read context/ (${err?.code || 'unknown error'}): ${err?.message || err}`)
    throw err
  })
  const fileHashPairs = []
  for (const entry of [...contextEntries].sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile()) {
      // Directories are the guard's intended, silent skip case. Anything
      // else (symlinks — Dirent.isFile() is false even when the symlink
      // resolves to a regular file) is surfaced instead of silently
      // dropped, since a change to only that entry would otherwise yield a
      // false REFINE_NOOP.
      if (!entry.isDirectory()) {
        console.warn(`evidence manifest: skipping non-regular entry context/${entry.name} (symlinks are not hashed)`)
      }
      continue
    }
    const content = await readFile(join(contextDir, entry.name))
    fileHashPairs.push({ path: join('context', entry.name), content })
  }
  const spinePath = join(runDir, 'coverage_spine.json')
  if (await fileExists(spinePath)) {
    fileHashPairs.push({ path: 'coverage_spine.json', content: await readFile(spinePath) })
  }
  const manifest = buildEvidenceManifest(fileHashPairs)
  return { ...manifest, hashes: { ...manifest.hashes, ...extraHashes } }
}

// I/O edge: the capability-lifecycle hash entry for the refine baseline. Phase 7
// runs after phase 2.5 decided, so the context resolves; if it somehow does not
// (a pre-0025 plan), the key is omitted and the next refine simply treats the
// lifecycle as changed — a false "do work", never a false no-op.
export async function capabilityLifecycleHashes(featureId, task) {
  const { resolveDecisionContext, buildCapabilityLifecycleFingerprint } = await import('../featureRouting/decisionContext.mjs')
  const decisionContext = await resolveDecisionContext({ featureId, task, env: process.env, allowTaskSelfHeal: true })
  if (!decisionContext.ok) return {}
  return { 'capability:lifecycle': await buildCapabilityLifecycleFingerprint({ decisionContext }) }
}

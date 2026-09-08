import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import {
  analyticsContrastsPath,
  assertSafeFamilyId,
  investigationBatchPath,
  investigationDir,
  investigationDossierPath,
  investigationFindingsPath,
  investigationHypothesesPath,
} from './paths.mjs'

const hasKeys = (value) => value != null && typeof value === 'object' && Object.keys(value).length > 0

function dossiersOf(dossiers) {
  if (Array.isArray(dossiers)) return dossiers
  if (dossiers && typeof dossiers === 'object') return Object.values(dossiers)
  return []
}

export function investigationSnapshotBundle(analytics) {
  const findings = analytics.findings ?? analytics.investigation?.findings ?? null
  const contrasts = analytics.contrasts ?? null
  const dossiers = dossiersOf(analytics.investigation?.dossiers)
  const hypotheses = analytics.investigation?.hypotheses ?? null
  const batch = analytics.investigation?.batch ?? null
  if (!hypotheses && !batch && dossiers.length === 0 && !hasKeys(findings) && !hasKeys(contrasts)) {
    return null
  }
  return {
    hypotheses,
    findings: hasKeys(findings) ? findings : null,
    batch,
    dossiers,
    contrasts: hasKeys(contrasts) ? contrasts : null,
  }
}

export async function writeInvestigationSnapshot(staging, bundle = {}) {
  const written = []
  const write = async (path, value) => {
    if (value == null) return
    await writeJsonAtomic(path, value)
    written.push(path)
  }
  await write(investigationHypothesesPath(staging), bundle.hypotheses)
  await write(investigationFindingsPath(staging), bundle.findings)
  await write(investigationBatchPath(staging), bundle.batch)
  if (hasKeys(bundle.contrasts)) await write(analyticsContrastsPath(staging), bundle.contrasts)
  for (const dossier of dossiersOf(bundle.dossiers)) {
    await write(investigationDossierPath(staging, dossier.familyId), dossier)
  }
  return written
}

async function readDossiers(snapshotRoot) {
  let names
  try {
    names = await readdir(join(investigationDir(snapshotRoot), 'dossiers'))
  } catch {
    return []
  }
  const files = names.filter((name) => name.endsWith('.json'))
  const entries = await Promise.all(files.map(async (name) => {
    const familyId = name.slice(0, -'.json'.length)
    try {
      assertSafeFamilyId(familyId)
    } catch {
      return null
    }
    return readJson(investigationDossierPath(snapshotRoot, familyId), null)
  }))
  return entries.filter(Boolean)
}

export async function readInvestigationSnapshot(snapshotRoot) {
  return {
    hypotheses: await readJson(investigationHypothesesPath(snapshotRoot), null),
    findings: await readJson(investigationFindingsPath(snapshotRoot), null),
    batch: await readJson(investigationBatchPath(snapshotRoot), null),
    contrasts: await readJson(analyticsContrastsPath(snapshotRoot), null),
    dossiers: await readDossiers(snapshotRoot),
  }
}

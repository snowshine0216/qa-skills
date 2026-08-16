import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson } from '../../../../../lib/json-io.mjs'
import {
  buildFoundationalReadinessCertificate,
  validateFoundationalReadinessCertificate,
} from './foundationalReadinessContract.mjs'
import { refreshFoundationalEvidenceInputs } from './foundationalEvidenceInputs.mjs'

export class Phase5FoundationDriftError extends Error {
  constructor(failures) {
    super(`HALT_PHASE5_FOUNDATION_DRIFT\n${failures.map((failure) => `- ${failure}`).join('\n')}`)
    this.name = 'Phase5FoundationDriftError'
    this.failures = [...failures]
  }
}

export function foundationalReadinessPath(runDir, featureId) {
  return join(runDir, 'context', `foundational_readiness_${featureId}.json`)
}

export async function resolveCertifiedPhase5aDraftPath(runDir, featureId) {
  const certificate = await readJson(foundationalReadinessPath(runDir, featureId), null)
  if (certificate?.schema_version !== 1 || certificate?.feature_id !== featureId || certificate?.status !== 'ready') return ''
  return String(certificate?.inputs?.draft?.path || '')
}

function coverageLedgerPath(runDir, featureId) {
  return join(runDir, 'context', `coverage_ledger_${featureId}.json`)
}

export async function writeFoundationalReadinessCertificate({ runDir, input, readiness }) {
  const evidenceInputs = await refreshFoundationalEvidenceInputs(runDir, input.evidenceInputs)
  const certificate = buildFoundationalReadinessCertificate({ ...input, evidenceInputs }, readiness)
  await writeJson(foundationalReadinessPath(runDir, input.featureId), certificate)
  return certificate
}

async function readRequired(path, label, failures) {
  try {
    return await readFile(path, 'utf8')
  } catch {
    failures.push(`${label} is missing or unreadable: ${path}`)
    return ''
  }
}

export async function assertPhase5FoundationReady({ featureId, runDir, draftPath }) {
  const failures = []
  const certificatePath = foundationalReadinessPath(runDir, featureId)
  const certificate = await readJson(certificatePath, null).catch((error) => {
    failures.push(`Foundational readiness certificate is missing or invalid: ${certificatePath} (${error.message})`)
    return null
  })
  if (!certificate) failures.push(`Foundational readiness certificate is missing or invalid: ${certificatePath}`)
  const ledgerPath = coverageLedgerPath(runDir, featureId)
  const [draftContent, ledgerContent] = await Promise.all([
    readRequired(draftPath, 'Certified Phase 5a draft', failures),
    readRequired(ledgerPath, 'Certified coverage ledger', failures),
  ])
  if (certificate) {
    try {
      const evidenceInputs = await refreshFoundationalEvidenceInputs(runDir, certificate.inputs?.evidence || [])
      const result = validateFoundationalReadinessCertificate(certificate, {
        featureId,
        draftPath,
        draftContent,
        ledgerPath,
        ledgerContent,
        evidenceInputs,
      })
      failures.push(...result.failures)
    } catch (error) {
      failures.push(`Certified foundational evidence is missing or unreadable: ${error.message}`)
    }
  }
  if (failures.length > 0) throw new Phase5FoundationDriftError(failures)
  return certificate
}

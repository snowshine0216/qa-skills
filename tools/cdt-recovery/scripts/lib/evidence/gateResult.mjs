import { createHash } from 'node:crypto'

const HASH = /^[a-f0-9]{64}$/
const flags = new Map([
  ['--stage', 'stage'],
  ['--contract', 'contract'],
  ['--receipt', 'receipts'],
  ['--receipts', 'receipts'],
  ['--evidence-root', 'evidenceRoot'],
])

const parsePair = (state, flag, value) => {
  const key = flags.get(flag)
  if (!key || value === undefined || state === null || state[key] !== undefined) return null
  return { ...state, [key]: value }
}

export const parseGateArguments = argv => {
  if (!Array.isArray(argv) || argv.length % 2 !== 0) return null
  const parsed = argv.reduce((state, value, index) => index % 2 === 0
    ? parsePair(state, value, argv[index + 1]) : state, {})
  return parsed !== null && /^\d+$/.test(parsed.stage ?? '') ? parsed : null
}

export const sha256 = bytes => bytes === null || bytes === undefined
  ? null : createHash('sha256').update(bytes).digest('hex')

const exactPlanDigest = contract => HASH.test(contract?.approvedPlan?.sha256 ?? '')
  ? contract.approvedPlan.sha256 : null

const validatedPacketDigest = (receipt, packetValidation) => {
  const receiptDigest = receipt?.packetDigest
  return packetValidation?.packetValid === true
    && packetValidation.packetDigest === receiptDigest && HASH.test(receiptDigest ?? '')
    ? receiptDigest : null
}

const validatedEvidenceDigest = (receipt, exitCode, issues) => {
  const digest = receipt?.approval?.evidenceDigest
  return exitCode === 0 && issues.length === 0 && HASH.test(digest ?? '') ? digest : null
}

const text = value => typeof value === 'string' && value.trim() === value && value.length > 0
const validatedBoundary = context => {
  const packet = context?.packet; const assurance = packet?.sessionIdentityAssurance
  const sessionValid = assurance === 'host-provided'
    ? text(packet.rootSessionId) && packet.freshSessionUserRef === null && packet.sessionObservabilityLimit === null
    : assurance === 'operator-attested' && packet.rootSessionId === null
      && text(packet.freshSessionUserRef) && text(packet.sessionObservabilityLimit)
  const valid = context?.packetValid === true && context?.installationValid === true
    && HASH.test(context?.personalInstallationDigest ?? '')
    && packet?.personalInstallationDigest === context.personalInstallationDigest
    && sessionValid && text(packet?.handoffPath) && text(packet?.transitionReceiptPath)
  return valid ? { personalInstallationDigest: context.personalInstallationDigest,
    rootSessionId: packet.rootSessionId, sessionIdentityAssurance: assurance,
    freshSessionUserRef: packet.freshSessionUserRef, sessionObservabilityLimit: packet.sessionObservabilityLimit,
    handoffPath: packet.handoffPath, transitionReceiptPath: packet.transitionReceiptPath }
    : { personalInstallationDigest: null, rootSessionId: null, sessionIdentityAssurance: null,
      freshSessionUserRef: null, sessionObservabilityLimit: null, handoffPath: null, transitionReceiptPath: null }
}

export const createGateResult = ({ stageId, exitCode, issues = [], contract = null,
  contractBytes = null, receipt = null, packetValidation = null, acceptedLimitations = [] }) => ({
  schema: 'cdt-stage-gate-result/v1', status: exitCode === 0 && issues.length === 0 ? 'ready' : 'blocked',
  stageId: stageId ?? null, gate: 'stage-evidence', planSha256: exactPlanDigest(contract),
  packetSha256: validatedPacketDigest(receipt, packetValidation),
  evidenceSha256: validatedEvidenceDigest(receipt, exitCode, issues), contractSha256: sha256(contractBytes),
  ...validatedBoundary(packetValidation), acceptedLimitations, issues,
})

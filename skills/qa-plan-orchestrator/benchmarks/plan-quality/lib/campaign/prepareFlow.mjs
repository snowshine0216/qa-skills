export const PREPARATION_STEPS = Object.freeze(['jira_catalog', 'github_eligible_capture', 'confluence_se', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge'])
const failure = message => { throw new Error(`PREPARE_FLOW: ${message}`) }
const freeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const immutable = value => freeze(structuredClone(value))
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const safe = value => typeof value === 'string' && value.length > 0 && !value.includes('/') && !value.includes('\\') && value !== '.' && value !== '..'
const validIdentity = identity => safe(identity?.campaign) && safe(identity?.case_id) && safe(identity?.lane) && Number.isInteger(identity?.trial) && identity.trial > 0 && Number.isInteger(identity?.attempt) && identity.attempt > 0
const validRecord = (record, identity, step) => record?.step === step && record?.status === 'captured' && same(record.identity, identity) && /^[0-9a-f]{64}$/.test(record.capture_digest ?? '') && Array.isArray(record.files) && record.files.length > 0 && record.files.every(file => typeof file?.path === 'string' && /^[0-9a-f]{64}$/.test(file.sha256 ?? ''))

export const createPrepareFlow = ({ readCaptureRecords, verifyCaptureRecord, writeCaptureRecord, captureFixture, captureLive, lockInputs }) => {
  if (![readCaptureRecords, verifyCaptureRecord, writeCaptureRecord, captureFixture, captureLive, lockInputs].every(fn => typeof fn === 'function')) failure('persisted capture and lock boundaries are required')
  const prepare = async ({ mode, identity, completed } = {}) => {
    if (completed !== undefined) failure('caller completion state is forbidden')
    if (!['fixture', 'live'].includes(mode)) failure('mode must be fixture or live')
    if (!validIdentity(identity)) failure('complete segment-safe campaign identity is required')
    const persisted = await readCaptureRecords(identity)
    if (!Array.isArray(persisted) || persisted.some((record, index) => !validRecord(record, identity, PREPARATION_STEPS[index]))) failure('persisted capture records are invalid')
    for (const record of persisted) {
      const verified = await verifyCaptureRecord(record, identity)
      if (verified?.ok !== true || !validRecord(verified.record, identity, record.step)) failure('persisted capture verification failed')
    }
    const capture = mode === 'fixture' ? captureFixture : captureLive
    const records = [...persisted]
    for (const step of PREPARATION_STEPS.slice(records.length)) {
      const record = await capture(step, identity)
      if (!validRecord(record, identity, step)) failure(`capture record is invalid for ${step}`)
      const verified = await verifyCaptureRecord(record, identity)
      if (verified?.ok !== true || !validRecord(verified.record, identity, step)) failure(`captured record verification failed for ${step}`)
      await writeCaptureRecord(immutable(verified.record), identity)
      records.push(immutable(verified.record))
    }
    for (const record of records.slice(persisted.length)) {
      const verified = await verifyCaptureRecord(record, identity)
      if (verified?.ok !== true || !validRecord(verified.record, identity, record.step)) failure('persisted capture verification failed')
    }
    return immutable(await lockInputs(records, identity))
  }
  return Object.freeze({ prepare })
}

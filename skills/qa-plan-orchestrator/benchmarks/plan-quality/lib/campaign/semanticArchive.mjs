import { join, relative } from 'node:path'
const SHA = /^[0-9a-f]{64}$/
const roles = Object.freeze({ 'generated-vs-golden': 'qa-plan-comparator', 'generated-vs-defects': 'qa-gap-analyzer' })
const freeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const immutable = value => freeze(structuredClone(value))
const safe = value => typeof value === 'string' && value.length > 0 && !/[\\/]/.test(value) && value !== '.' && value !== '..'
const validIdentity = value => safe(value?.campaign) && safe(value?.case_id) && safe(value?.lane) && Number.isInteger(value?.trial) && value.trial > 0 && Number.isInteger(value?.attempt) && value.attempt > 0
const contained = (root, path) => { const rel = relative(root, path); return rel !== '' && !rel.startsWith('..') && !rel.includes('..\\') }

export const createSemanticArchive = ({ canonical_gap_miner_root, archive_root, realpath, exists, dispatch, archiveDirectoryNoReplace, hashDirectory }) => {
  if (![realpath, exists, dispatch, archiveDirectoryNoReplace, hashDirectory].every(fn => typeof fn === 'function')) throw new Error('SEMANTIC_ARCHIVE: injected I/O boundaries are required')
  const run = async ({ identity, judge, run: number }) => {
    const captured = immutable(identity)
    if (!validIdentity(captured) || !roles[judge] || !Number.isInteger(number) || number < 1) throw new Error('SEMANTIC_ARCHIVE: complete identity, judge, and run are required')
    const [gapRoot, archiveRoot] = await Promise.all([realpath(canonical_gap_miner_root), realpath(archive_root)])
    const source = join(gapRoot, judge, `run-${number}`)
    const destination = join(archiveRoot, captured.campaign, captured.case_id, captured.lane, `trial-${captured.trial}`, `attempt-${captured.attempt}`, judge, `run-${number}`)
    if (!contained(gapRoot, source) || !contained(archiveRoot, destination)) throw new Error('SEMANTIC_ARCHIVE: canonical roots reject redirected output')
    if (await exists(source)) throw new Error('SEMANTIC_ARCHIVE: pre-existing canonical gap-miner directory is forbidden')
    const role = roles[judge]; const output = await dispatch(immutable({ role, identity: captured, judge, run: number, canonical_directory: source }))
    if (output?.role !== role || output?.output_directory !== source) throw new Error('SEMANTIC_ARCHIVE: dispatcher did not attest canonical output')
    const source_digest = await hashDirectory(source)
    if (!SHA.test(source_digest ?? '')) throw new Error('SEMANTIC_ARCHIVE: source hash is invalid')
    const published = await archiveDirectoryNoReplace(immutable({ source, destination, identity: captured, judge, run: number }))
    const receipt = immutable({ ...published, schema_version: 1, issuer: 'plan-quality-semantic-archive', status: 'issued', identity: captured, judge, run: number, role })
    const destination_digest = await hashDirectory(destination)
    if (!SHA.test(destination_digest ?? '') || receipt?.source !== source || receipt?.destination !== destination || receipt?.source_digest !== source_digest || receipt?.destination_digest !== source_digest || receipt?.created !== true || receipt?.no_replace !== true || destination_digest !== source_digest) throw new Error('SEMANTIC_ARCHIVE: whole-directory archive integrity failed')
    return immutable({ schema_version: 1, issuer: 'plan-quality-semantic-archive', status: 'issued', judge, run: number, role, identity: captured, source, destination, source_digest, destination_digest, created: true, no_replace: true, receipt })
  }
  const runJudgePair = async args => immutable({ judge: args?.judge, archives: await Promise.all([1, 2].map(number => run({ ...args, run: number }))) })
  return Object.freeze({ run, runJudgePair })
}

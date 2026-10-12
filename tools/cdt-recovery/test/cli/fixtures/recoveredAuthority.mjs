// Explicit local preparation is required; original authority bytes are not published.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { isAbsolute, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = fileURLToPath(new URL('../../../../../', import.meta.url))
const readRepository = path => readFileSync(join(repositoryRoot, path))
const contract = JSON.parse(readRepository('docs/plans/customer-defect-trends-recovery/execution-contract.json'))
const manifest = JSON.parse(readRepository(contract.reference.manifestPath))
const bindings = new Map([
  ...contract.approvedPlan.digestSet.map(({ path, sha256 }) => [path, sha256]),
  ...manifest.acceptanceInputs.map(({ path, sha256 }) => [path, sha256]),
  ...manifest.files.filter(({ sourcePath }) => sourcePath).map(({ sourcePath, sourceSha256 }) => [sourcePath, sourceSha256]),
])

export function readRecoveredAuthorityBytes(path) {
  const logicalPath = isAbsolute(path) ? relative(repositoryRoot, path) : path
  const expected = bindings.get(logicalPath)
  if (!expected) return readRepository(logicalPath)
  const authorityRoot = process.env.CDT_TEST_AUTHORITY_ROOT
  const bytes = readFileSync(join(authorityRoot || repositoryRoot, logicalPath))
  const actual = createHash('sha256').update(bytes).digest('hex')
  if (actual !== expected) throw new Error(`Recovered authority digest mismatch: ${logicalPath}`)
  return bytes
}

import { boundTracePrefix } from './boundTracePrefix.mjs'
import { validateWorkspaceExecutionReceipt } from './workspaceExecutionReceipt.mjs'

const SHA = /^[0-9a-f]{64}$/
const failure = message => { throw new Error(`PRODUCTION_QPO_BINDING: ${message}`) }
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const digestFor = record => record?.binding_digest ?? record?.digest
const digest = value => typeof value === 'string' && SHA.test(value)

export const createDurableBindingVerifier = ({ readJson, readFile, hashFile, phaseRows }) => {
  if (![readJson, readFile, hashFile].every(fn => typeof fn === 'function') || !Array.isArray(phaseRows)) failure('JSON, bytes, digest, and phase proof boundaries are required')
  const coordinate = async (value, identity) => Boolean(value?.path && value?.digest && same(value.identity, identity) && await hashFile(value.path) === value.digest)
  const traceCoordinate = async (value, identity) => Boolean(value?.path && value?.digest && same(value.identity, identity) && boundTracePrefix({ bytes: await readFile(value.path), digest: value.digest }))
  const receipt = async ({ destination, digest, receiptPath, identity }) => {
    const value = await readJson(receiptPath)
    return value?.destination === destination && value.destination_digest === digest && value.no_replace === true && same(value.identity, identity) && await hashFile(destination) === digest
  }
  const materialization = async ({ proof, sources, identity }) => {
    const manifest = proof?.manifest; const materializedReceipt = proof?.receipt
    if (!digest(proof?.approved_manifest_digest) || !await coordinate(manifest, identity) || !await coordinate(materializedReceipt, identity)) return false
    const [value, derived] = await Promise.all([readJson(materializedReceipt.path), readJson(manifest.path)])
    return value?.schema_version === 1 && value?.issuer === 'plan-quality-input-materializer' && value?.status === 'issued' && same(value.identity, identity)
      && value?.approved_manifest?.digest === proof.approved_manifest_digest && value?.derived_manifest?.path === manifest.path
      && derived?.materialization_receipt === materializedReceipt.path && derived?.materialization_receipt_digest === materializedReceipt.digest && value?.approved_lock?.path && digest(value?.approved_lock?.digest)
      && value?.no_replace === true && Array.isArray(value?.files) && value.files.length > 0
      && value.files.every(file => file?.original?.path && digest(file?.original?.digest) && file?.materialized?.path && file.original.digest === file.materialized.digest)
      && sources?.manifest?.path === manifest.path && sources?.manifest?.digest === manifest.digest
  }
  return async ({ identity, bindingDigest, path }) => {
    try {
      const binding = await readJson(path); const sourceNames = ['task', 'run', 'trace', 'plan', 'manifest', 'input_lock', 'receipt']; const publicationNames = ['discovery', 'issued_receipt']
      const bindingReceiptOk = await receipt({ destination: path, digest: bindingDigest, receiptPath: `${path}.receipt.json`, identity })
      const sourcesOk = sourceNames.length === Object.keys(binding.sources ?? {}).length && (await Promise.all(sourceNames.map(name => name === 'trace' ? traceCoordinate(binding.sources?.[name], identity) : coordinate(binding.sources?.[name], identity)))).every(Boolean)
      const publicationsOk = publicationNames.length === Object.keys(binding.publications ?? {}).length && (await Promise.all(publicationNames.map(name => receipt({ destination: binding.publications?.[name]?.path, digest: binding.publications?.[name]?.digest, receiptPath: binding.publications?.[name]?.receipt_path, identity })))).every(Boolean)
      const archives = Object.values(binding.archives ?? {})
      const archivesOk = archives.length === 2 && (await Promise.all(archives.map(value => same(value.identity, identity) && value.no_replace === true && receipt({ destination: value.destination, digest: value.destination_digest, receiptPath: value.receipt_path, identity })))).every(Boolean)
      const discovery = await readJson(binding.publications?.discovery?.path); const sourcesMatch = sourceNames.every(name => discovery.sources?.[name]?.path === binding.sources?.[name]?.path && discovery.sources?.[name]?.digest === binding.sources?.[name]?.digest)
      const traceOk = discovery.trace?.length === phaseRows.length && discovery.trace.every((row, index) => row.phase === phaseRows[index] && row.status === 'terminal')
      const hookOk = binding.hook?.phase === 'phase7' && binding.hook?.status === 'terminal' && discovery.hook?.phase === 'phase7' && discovery.hook?.status === 'terminal'
      const materializationOk = await materialization({ proof: binding.materialization, sources: binding.sources, identity })
        && JSON.stringify(discovery.materialization) === JSON.stringify(binding.materialization)
      const workspaceExecutionOk = await coordinate(binding.workspace_execution, identity)
        && validateWorkspaceExecutionReceipt(await readJson(binding.workspace_execution.path), { identity })
      return { ok: same(binding.identity, identity) && binding.ok === true && binding.child_receipt_validation?.ok === true && await hashFile(path) === bindingDigest && bindingReceiptOk && sourcesOk && publicationsOk && archivesOk && same(discovery.identity, identity) && sourcesMatch && traceOk && hookOk && materializationOk && workspaceExecutionOk }
    } catch { return { ok: false } }
  }
}

export const createProductionQpoBinding = ({ bindingPath, readBinding, deriveBinding, publish, verifyPublishedBinding, workspacePresent, disposeWorkspace, verifyArchiveReceipt = async () => false, afterBindingPublished = async () => {}, canAdoptExisting = async () => false }) => {
  if (![bindingPath, readBinding, deriveBinding, publish, verifyPublishedBinding, workspacePresent, disposeWorkspace, verifyArchiveReceipt, afterBindingPublished, canAdoptExisting].every(value => typeof value === 'function')) failure('binding, publication, verification, workspace, and post-publication boundaries are required')
  const verifyBinding = async ({ identity, bindingDigest }) => {
    if (!SHA.test(bindingDigest ?? '')) failure('binding digest is required')
    const checked = await verifyPublishedBinding({ identity, bindingDigest, path: bindingPath(identity) })
    if (checked?.ok !== true) failure('binding verification failed')
    return Object.freeze({ ...checked, identity, binding_digest: bindingDigest })
  }
  const prepareBinding = async ({ identity, qpo }) => {
    const path = bindingPath(identity)
    const existing = await readBinding(path).catch(error => error?.code === 'ENOENT' ? null : Promise.reject(error))
    if (existing) {
      const bindingDigest = digestFor(existing)
      try {
        await verifyBinding({ identity, bindingDigest })
        return Object.freeze({ ok: true, identity, binding_digest: bindingDigest, reused: true })
      } catch (error) {
        if (!await canAdoptExisting(path)) throw error
        const derived = await deriveBinding({ identity, qpo })
        if (!(derived?.bytes instanceof Uint8Array) || !derived?.receipt || !Array.isArray(derived.publications)) throw error
        for (const publication of derived.publications) await publish(publication)
        const adopted = await publish({ destination: path, receiptPath: `${path}.receipt.json`, expectedBytes: derived.bytes, receipt: derived.receipt })
        await verifyBinding({ identity, bindingDigest: adopted.digest })
        return Object.freeze({ ...(derived.result ?? {}), ok: true, identity, binding_digest: adopted.digest, reused: true })
      }
    }
    const derived = await deriveBinding({ identity, qpo })
    if (!(derived?.bytes instanceof Uint8Array) || !derived?.receipt || !Array.isArray(derived.publications)) failure('derived binding bytes, receipt, and publications are required')
    for (const publication of derived.publications) await publish(publication)
    const issued = await publish({ destination: path, receiptPath: `${path}.receipt.json`, expectedBytes: derived.bytes, receipt: derived.receipt })
    await verifyBinding({ identity, bindingDigest: issued.digest })
    await afterBindingPublished({ identity, bindingDigest: issued.digest, path })
    return Object.freeze({ ...(derived.result ?? {}), ok: true, identity, binding_digest: issued.digest, reused: issued.reused })
  }
  const disposeBoundWorkspace = async ({ identity, bindingDigest }) => {
    await verifyBinding({ identity, bindingDigest })
    if (!await verifyArchiveReceipt({ identity, bindingDigest })) failure('binding archive verification failed')
    if (!await workspacePresent(identity)) {
      return Object.freeze({ disposed: true, reused: true })
    }
    await disposeWorkspace({ identity, bindingDigest })
    return Object.freeze({ disposed: true, reused: false })
  }
  return Object.freeze({ prepareBinding, verifyBinding, disposeBoundWorkspace })
}

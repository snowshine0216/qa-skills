import { readFile } from 'node:fs/promises'

const readIfPresent = async (path) => {
  try { return await readFile(path, 'utf8') } catch { return null }
}

const matchingRequests = (manifest, outputFile) => {
  if (!Array.isArray(manifest?.requests)) return null
  return manifest.requests.filter((request) => request?.openclaw?.args?.output_file === outputFile)
}

const declaredPaths = (requests) => requests
  .map((request) => request.openclaw.args)
  .filter((args) => Object.hasOwn(args, 'dispatch_receipt_path'))
  .map((args) => args.dispatch_receipt_path)

export async function inspectReceiptProtocol(manifestPath, outputFile) {
  if (!manifestPath) return { required: null, warning: 'dispatch manifest path was not recorded' }
  const text = await readIfPresent(manifestPath)
  if (text === null) return { required: null, warning: 'dispatch manifest is unreadable' }
  let manifest
  try { manifest = JSON.parse(text) } catch { return { required: null, warning: 'dispatch manifest is invalid JSON' } }
  const requests = matchingRequests(manifest, outputFile)
  if (requests === null) return { required: null, warning: 'dispatch manifest requests must be an array' }
  if (requests.length === 0) return { required: null, warning: 'dispatch manifest has no matching output request' }
  const paths = declaredPaths(requests)
  if (paths.some((path) => typeof path === 'string' && path.trim() !== '')) {
    return { required: true, warning: null }
  }
  return paths.length === 0
    ? { required: false, warning: null }
    : { required: null, warning: 'dispatch_receipt_path must be a non-empty string' }
}

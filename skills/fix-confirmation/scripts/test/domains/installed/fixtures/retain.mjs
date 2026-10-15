import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha } from './installation.mjs'

export function retain(name, f, evidence) {
  if (!process.env.T17_EVIDENCE_ROOT) return
  const root = process.env.T17_EVIDENCE_ROOT
  mkdirSync(root, { recursive: true })
  const rawDocuments = retainDocuments(root, name, evidence)
  const commands = existsSync(join(f.outside, 'commands.jsonl')) ? readFileSync(join(f.outside, 'commands.jsonl'), 'utf8') : ''
  writeFileSync(join(root, name+'-commands.jsonl'), commands)
  writeFileSync(join(root, name+'.json'), JSON.stringify({ schema: 't17-installed-focused/v1',
    observedAt: new Date().toISOString(), sourceRoot: f.installed, manifest: f.manifest,
    packageClosure: 'Physical copied npm ci --ignore-scripts package tree; internal links confined to installed root',
    nodeVersion: process.version, rawDocuments, commandLogSha256: sha(commands), evidence, limits: 'Software synthetic fixture protocol only; no model/billing, human/principal/customer or activation claim' }, null, 2)+'\n')
}

export function retainFailure(name, f, error) {
  if (!process.env.T17_EVIDENCE_ROOT) return
  const root = process.env.T17_EVIDENCE_ROOT
  retain(name, f, { error: error.message, commands: existsSync(join(f.outside, 'commands.jsonl')) ?
    readFileSync(join(f.outside, 'commands.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [] })
  cpSync(f.state, join(root, name+'-state'), { recursive: true, verbatimSymlinks: true })
}

function suppliedDocuments(value, pointer = '$') {
  if (!value || typeof value !== 'object') return []
  if (typeof value.markdown === 'string' && typeof value.sha256 === 'string')
    return [{ pointer, markdown: value.markdown, expectedSha256: value.sha256 }]
  return Object.entries(value).flatMap(([key, child]) => suppliedDocuments(child, pointer+'.'+key))
}
function retainDocuments(root, name, evidence) {
  const directory = join(root, name+'-documents'); mkdirSync(directory, { recursive: true })
  return suppliedDocuments(evidence).map((document, index) => {
    const bytes = Buffer.from(document.markdown, 'utf8'), path = join(directory, index+'.md')
    if (sha(bytes) !== document.expectedSha256) throw new Error('SUPPLIED_DOCUMENT_DIGEST_MISMATCH')
    writeFileSync(path, bytes)
    return { pointer: document.pointer, path, bytes: bytes.length, sha256: sha(bytes), encoding: 'raw UTF-8' }
  })
}

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function retain(name, f, evidence) {
  if (!process.env.T17_EVIDENCE_ROOT) return
  const root = process.env.T17_EVIDENCE_ROOT
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, name+'.json'), JSON.stringify({ schema: 't17-installed-focused/v1',
    observedAt: new Date().toISOString(), sourceRoot: f.installed, manifest: f.manifest,
    packageClosure: 'Physical copied npm ci --ignore-scripts package tree; internal links confined to installed root',
    nodeVersion: process.version, evidence, limits: 'Software synthetic fixture protocol only; no model/billing, human/principal/customer or activation claim' }, null, 2)+'\n')
}

export function retainFailure(name, f, error) {
  if (!process.env.T17_EVIDENCE_ROOT) return
  const root = process.env.T17_EVIDENCE_ROOT
  retain(name, f, { error: error.message, commands: existsSync(join(f.outside, 'commands.jsonl')) ?
    readFileSync(join(f.outside, 'commands.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [] })
  cpSync(f.state, join(root, name+'-state'), { recursive: true, verbatimSymlinks: true })
}

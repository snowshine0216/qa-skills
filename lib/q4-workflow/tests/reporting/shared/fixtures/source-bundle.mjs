import { readFileSync } from 'node:fs'
import { digestBytes } from '../../../../evidence/codec.mjs'

export function authored(checkpoint) {
  const ref = checkpoint.snapshot.projection.bindings[0]
  const render = path => readFileSync(new URL(path, import.meta.url), 'utf8')
    .replaceAll('{{INVENTORY_REVISION}}', ref.revisionId).replaceAll('{{INVENTORY_DIGEST}}', ref.digest)
  const document = markdown => ({ markdown, sha256: digestBytes(markdown) })
  return { binding: checkpoint.snapshot.authoringBinding,
    weekly: document(render('../../weekly/fixtures/accepted-weekly.md')),
    detail: document(render('./accepted-detail.md')), selectedResults: [], claims: [],
    origin: { kind: 'supplied', actor: 'fixture-author', provenance: 'Explicit authored regression fixture; no model dispatch',
      actualAt: '2026-10-16T16:06:00+08:00' } }
}

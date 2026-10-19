import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { sha256Bytes } from '../../../../../../lib/canonical-json.mjs'
import { fixture, tree, json } from '../planSync.fixtures.mjs'

export async function matrixFixture(transform = (objects) => objects) {
  const source = (await readFile(new URL('../../fixtures/coverage-contract-v2/inline_qa_plan.md', import.meta.url), 'utf8'))
    .split('\n').filter((line) => !line.includes('Iterates:')).join('\n')
  const matrix = JSON.parse(await readFile(new URL('../../fixtures/subObjectV1/matrix.json', import.meta.url)))
  const objects = { ...matrix, objects: matrix.objects.map((entry) => ({ ...entry, created: false })) }
  return fixture({ source, objects: transform(objects) })
}

export async function adoptionPacket(f, objects) {
  const sourceBytes = Buffer.from(f.source)
  const objectsBytes = Buffer.from(json(objects))
  await writeFile(join(f.runDir, 'adopt-source.md'), sourceBytes)
  await writeFile(join(f.runDir, 'adopt-objects.json'), objectsBytes)
  const packet = { schema_version: 1, previous_manifest_hash: f.manifest.content_hash,
    input_hashes: Object.fromEntries(Object.entries(await tree(f.runDir)).filter(([path]) => !path.startsWith('adopt-'))),
    source_plan: { path: 'adopt-source.md', sha256: sha256Bytes(sourceBytes) },
    objects: { path: 'adopt-objects.json', sha256: sha256Bytes(objectsBytes) } }
  const adoptionPath = join(f.runDir, 'adoption.json')
  await writeFile(adoptionPath, json(packet))
  return adoptionPath
}

export const component = (id, status = 'ready', field = 'row_count') => ({
  component_id: id, status, verification: {
    component_id: id, status, verified_field: field, observed_value: 10,
    verified_at: '2026-10-19T00:00:00Z', evidence_ref: 'synthetic/evidence.png',
  },
})

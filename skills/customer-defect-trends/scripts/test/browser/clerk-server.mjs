import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTrendsHttpOptions } from '../../lib/http/serve.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { writeManagerProjection } from '../../lib/projection/write.mjs'
import { writeRecord } from '../../lib/record/persist.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')

export const CLERK_PLANTED_SOURCE = Object.freeze({
  summary: 'Acme Fixture Co cannot export INC0012345',
  description: 'Export filter failed for Acme Fixture Co on INC0012345. Coverage missed the derived metric number format.',
  comments: ['Please see INC0012345'],
  affectedCustomersPlaintext: 'Acme Fixture Co, INC0012345',
})

const clerkRecords = () => [
  trendsRecord({
    key: 'BCFR-A001',
    escalated: true,
    defectRelease: 'Never',
    statusCategory: 'done',
  }),
  trendsRecord({
    key: 'BCFR-Z001',
    defectRelease: 'Never',
    statusCategory: 'done',
  }),
  trendsRecord({
    key: 'BCFR-V001',
    defectRelease: 'Never',
    statusCategory: 'done',
  }),
]

const listen = (server) => new Promise((resolve, reject) => {
  server.once('error', reject)
  server.listen(0, '127.0.0.1', resolve)
})

export async function startClerkServer() {
  const outputRoot = mkdtempSync(join(tmpdir(), 'cdt-trends-clerk-'))
  const seed = async () => {
    await Promise.all(clerkRecords().map((record) => writeRecord(outputRoot, record)))
    await writeManagerProjection(outputRoot, { skillDir: SKILL_DIR })
  }
  await seed()
  const server = createTrendsServer(createTrendsHttpOptions({
    outputRoot,
    skillDir: SKILL_DIR,
    runtime: {
      readDraftInput: async () => CLERK_PLANTED_SOURCE,
      readAffectedCustomers: async () => 'Acme Fixture Co, INC0012345',
    },
  }))
  await listen(server)
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    outputRoot,
    reset: seed,
    close: () => new Promise((resolveClose) => {
      server.close(() => {
        rmSync(outputRoot, { recursive: true, force: true })
        resolveClose()
      })
    }),
  }
}

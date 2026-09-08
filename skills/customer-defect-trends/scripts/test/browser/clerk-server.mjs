import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ISSUE_PREVIEW_SCHEMA_VERSION } from '../../lib/customer/preview.mjs'
import { createTrendsHttpOptions } from '../../lib/http/serve.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { DRAFT_SCHEMA_VERSION, writeDraft } from '../../lib/overlay/draftSchema.mjs'
import { writeManagerProjection } from '../../lib/projection/write.mjs'
import { writeRecord } from '../../lib/record/persist.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'
import {
  clerkAssessment,
  clerkEvidence,
  clerkExtraRecords,
  clerkOverlayFlags,
  pausedCurrent,
} from './fixtures/clerk.mjs'

export { CLERK_KEYS } from './fixtures/clerk.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')

export const CLERK_PLANTED_SOURCE = Object.freeze({
  summary: 'Acme Fixture Co cannot export INC0012345',
  description: 'Export filter failed for Acme Fixture Co on INC0012345. Coverage missed the derived metric number format.',
  comments: ['Please see INC0012345'],
  affectedCustomersPlaintext: 'Acme Fixture Co, INC0012345',
})

export const CLERK_A001_DRAFT = Object.freeze({
  schemaVersion: DRAFT_SCHEMA_VERSION,
  key: 'BCFR-A001',
  deliverySurface: ['Library-Prompt'],
  capability: ['export'],
  rcaClass: 'missed-test',
  rcaGist: 'Coverage missed the export filter.',
})

const restKeys = Array.from({ length: 20 }, (_, index) => `BCFR-R${String(index + 1).padStart(3, '0')}`)

const customersFor = (key) => {
  if (key === 'BCFR-A001') return ['Acme Fixture Co']
  if (key === 'BCFR-Z001') return ['Beta Fixture']
  if (key === 'BCFR-V001') return ['Acme Fixture Co', 'Beta Fixture']
  const n = Number(String(key).replace(/\D/g, '')) || 0
  return [n % 2 === 0 ? 'Acme Fixture Co' : 'Beta Fixture']
}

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
  ...restKeys.map((key) => trendsRecord({
    key,
    defectRelease: 'Never',
    statusCategory: 'done',
  })),
  ...clerkExtraRecords(),
]

const clerkPreview = (records) => ({
  schemaVersion: ISSUE_PREVIEW_SCHEMA_VERSION,
  entries: records.map((record) => ({
    key: record.key,
    summary: `Summary for ${record.key}`,
    status: record.key === 'BCFR-A001' ? 'Waiting for customer' : 'In Progress',
    customers: customersFor(record.key),
  })),
})

const listen = (server) => new Promise((resolve, reject) => {
  server.once('error', reject)
  server.listen(0, '127.0.0.1', resolve)
})

export async function startClerkServer({ mode = 'default' } = {}) {
  const outputRoot = mkdtempSync(join(tmpdir(), 'cdt-trends-clerk-'))
  const seed = async () => {
    rmSync(join(outputRoot, 'reviews'), { recursive: true, force: true })
    await Promise.all(clerkRecords().map((record) => writeRecord(outputRoot, record)))
    await writeDraft(outputRoot, CLERK_A001_DRAFT)
    await writeManagerProjection(outputRoot, { skillDir: SKILL_DIR })
  }
  await seed()
  const server = createTrendsServer(createTrendsHttpOptions({
    outputRoot,
    skillDir: SKILL_DIR,
    runtime: {
      readDraft: async (key) => (key === 'BCFR-A001' ? { ...CLERK_A001_DRAFT } : null),
      readDraftInput: async () => CLERK_PLANTED_SOURCE,
      readAffectedCustomers: async () => 'Acme Fixture Co, INC0012345',
      readIssuePreview: async () => clerkPreview(clerkRecords()),
      readAssessment: async (key) => clerkAssessment(key),
      readEvidence: async (key) => clerkEvidence(key),
      readOverlayFlags: async (key) => clerkOverlayFlags(key),
      ...(mode === 'paused' ? { readCurrent: async () => pausedCurrent() } : {}),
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

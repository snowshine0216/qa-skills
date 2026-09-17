import { join } from 'node:path'
import { readJson, readJsonOrFailure } from '../../../../../lib/json-io.mjs'
import {
  releaseBundleManifestPath, releaseBundleVersionDir,
} from '../analytics/releaseBundle.mjs'
import { readCurrent } from '../refresh/pointer.mjs'
import { readReleaseBundle } from '../refresh/releaseBundle.mjs'
import { snapshotDir } from '../refresh/store.mjs'
import { managerProjectionPath } from '../projection/write.mjs'
import { currentFrom } from './pin.mjs'
import {
  buildReleaseContext, isRetainedPublication, parseReleaseRequest, resolvePinnedReleaseContext,
} from './releaseContext.mjs'

const LIST = '/api/test-matrix'
const SCHEMA = 'customer-defect-trends-test-matrix/v1'
const parseUrl = (request) => new URL(request.url ?? '/', 'http://localhost')
const listed = (value) => (Array.isArray(value) ? value : [])

async function releaseSelection({ outputRoot, current, release, version, retained = false }) {
  if (!outputRoot || !current?.snapshotId || !release) return null
  const root = snapshotDir(outputRoot, current.snapshotId)
  const [projection, refresh] = await Promise.all([
    readJson(managerProjectionPath(root), null),
    readJson(join(root, 'refresh-manifest.json'), null),
  ])
  if (retained && !isRetainedPublication(refresh, current.snapshotId)) return null
  const pin = retained ? { snapshotId: current.snapshotId, reviewRevision: refresh.reviewRevision } : current
  if (version) {
    const manifest = await readJson(releaseBundleManifestPath(root, release, version), null)
    if (manifest == null) return null
    const ledgers = await readJsonOrFailure(
      join(releaseBundleVersionDir(root, release, version), 'evidence-ledgers.json'), null,
    )
    if (ledgers.failure) {
      return {
        corrupt: true, ledgers: null,
        context: buildReleaseContext({
          current: pin, projection, bundle: { ...manifest, release, version }, caseRevision: null,
        }),
        bundle: { ...manifest, release, artifacts: {} },
      }
    }
  }
  const bundle = await readReleaseBundle(root, release, version)
  const ledgers = bundle.artifacts?.['evidence-ledgers.json'] ?? null
  return {
    bundle, ledgers, corrupt: false,
    context: buildReleaseContext({ current: pin, projection, bundle, caseRevision: null }),
  }
}

function matrixPayload(selected) {
  const analytics = selected.bundle.artifacts?.['analytics.json'] ?? {}
  const ledgers = selected.ledgers ?? {}
  return {
    schemaVersion: SCHEMA,
    context: { ...selected.context, caseRevision: null },
    caseRefs: listed(ledgers.caseRefs),
    coverageScopes: listed(ledgers.coverageScopes),
    matrix: { cells: listed(analytics.matrix?.cells) },
  }
}

async function readMatrix({ outputRoot, release, bundleVersion, requestedContext }) {
  const current = outputRoot ? await readCurrent(outputRoot) : null
  const loadCurrent = () => releaseSelection({ outputRoot, current, release })
  const loadPinned = (expected) => {
    if (!expected.snapshotId || !expected.featureRelease || !expected.bundleVersion) return null
    return releaseSelection({
      outputRoot, current: { snapshotId: expected.snapshotId },
      release: expected.featureRelease, version: expected.bundleVersion, retained: true,
    })
  }
  const selected = requestedContext
    ? await resolvePinnedReleaseContext({ requested: requestedContext, loadPinned, loadCurrent })
    : await releaseSelection({ outputRoot, current, release, version: bundleVersion })
  if (selected?.error || selected == null) return selected ?? { error: 'stale_context' }
  if (selected.corrupt) return { error: 'origin_source_unavailable' }
  return matrixPayload(selected)
}

export function createTestMatrixHandlers(options = {}) {
  return Object.freeze({
    list: async (release, bundleVersion, context) => {
      void currentFrom(options)
      return readMatrix({
        outputRoot: options.outputRoot, release, bundleVersion, requestedContext: context,
      })
    },
  })
}

export async function dispatchTestMatrixRead(handlers, request) {
  if (request.method !== 'GET') return null
  const url = parseUrl(request)
  if (url.pathname !== LIST) return null
  const selection = parseReleaseRequest(url)
  if (selection.error) return selection
  return handlers.list(selection.release, selection.bundleVersion, selection.context)
}

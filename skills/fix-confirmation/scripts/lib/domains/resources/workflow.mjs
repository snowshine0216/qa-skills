import { runFixConfirmation } from '../confirmation/workflow.mjs'
import { validateResources, RESOURCE_SCHEMA } from '../../../../../../lib/q4-workflow/resources/contract.mjs'
import { readResources } from '../../../../../../lib/q4-workflow/resources/workflow.mjs'

export async function runFixConfirmationWithResources(input, dependencies = {}) {
  const { resources, ...confirmation } = structuredClone(input)
  try { validateResources(resources) }
  catch (error) { return { apiVersion: 'q4-workflow/v1', exitCode: 1, error: error.message } }
  const result = await runFixConfirmation({ ...confirmation,
    effort: { schema: RESOURCE_SCHEMA, sourceId: resources.sourceId, rawLocation: 'usage.envelope.effort' },
    usage: { schema: RESOURCE_SCHEMA, envelope: resources } }, dependencies)
  if (!result.workId || result.save?.status !== 'saved') return result
  const detail = await readResources(result.workId, { store: dependencies.store, revision: result.revisionId })
  return { ...result, resources: detail.resources,
    resourceBinding: { revisionId: detail.revisionId, snapshotDigest: detail.snapshotDigest, asOf: detail.asOf } }
}

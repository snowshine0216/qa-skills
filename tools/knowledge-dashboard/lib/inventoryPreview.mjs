const previewFailure = ({ artifactId, operation, cause }) => {
  const detail = cause instanceof Error ? cause.message : String(cause)
  const error = new Error(`${operation} failed for artifact "${artifactId}": ${detail}`, { cause })
  error.code = 'ARTIFACT_PREVIEW_FAILED'
  error.artifact_id = artifactId
  return error
}

export const readInventoryPreview = async ({ artifactReader, artifactId, operation }) => {
  try {
    return await artifactReader.inventoryPreview(artifactId)
  } catch (cause) {
    throw previewFailure({ artifactId, operation, cause })
  }
}

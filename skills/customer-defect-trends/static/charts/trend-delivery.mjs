export const CHURN_AXIS_LABEL = 'churn (LOC)'

export const hasChurn = (rows) => rows.some((row) => row.churnLoc != null)

const overlayItem = (key, label, values, tone, axis, dashed = false) => ({
  key,
  label,
  values,
  dashed,
  tone,
  axis,
})

export function deliverySeries(rows, axisKey) {
  const features = overlayItem(
    'features-released',
    'Features released',
    rows.map((row) => row.featuresReleased ?? 0),
    'feat',
    axisKey,
  )
  if (!hasChurn(rows)) return [features]
  return [
    features,
    overlayItem(
      'code-churn',
      'Code churn',
      rows.map((row) => (row.churnLoc == null ? null : row.churnLoc)),
      'churn',
      'churn',
      true,
    ),
  ]
}

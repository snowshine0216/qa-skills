const REQUIRED_MISS_SHAPES = Object.freeze([
  'presence_only_expected_text',
  'observation_as_oracle',
  'in_menu_applicability_silence',
])

const REQUIRED_KEYS = Object.freeze([
  'BCED-5432',
  'BCVE-6124',
  'BCED-5250',
  'BCIN-9016',
  'BCFR-4963',
])

function featureMap(casesDoc) {
  const rows = casesDoc?.features || casesDoc?.cases || []
  return new Map(rows.map((row) => [row.key, row]))
}

function blockersOf(row) {
  return [...(row?.blockers || []), ...(row?.clear_controls || []).filter((item) => item.blocking)]
}

export function validateRecallCampaign(campaign, casesDoc, sealed) {
  const errors = []
  const listed = (campaign?.cases || []).map((row) => row.key)
  if (listed.length === REQUIRED_KEYS.length) {
    for (const key of REQUIRED_KEYS) {
      if (!listed.includes(key)) errors.push(`missing campaign key ${key}`)
    }
  }
  const features = featureMap(casesDoc)
  for (const row of campaign?.cases || []) {
    const feature = features.get(row.key)
    if (row.role === 'training') {
      const blockers = (feature?.blockers || []).filter((item) => item.blocking !== false)
      if (blockers.length === 0) errors.push(`training ${row.key} has no blocker labels`)
    }
    if (row.role === 'canary' && (feature?.blockers || []).length > 0) {
      errors.push(`canary ${row.key} must not carry scored blockers`)
    }
  }
  const shapes = [
    ...(sealed?.miss_shapes || []),
    ...(sealed?.blockers || []),
    ...(sealed?.labels || []),
  ].map((row) => row.miss_shape).filter(Boolean)
  for (const shape of REQUIRED_MISS_SHAPES) {
    if (!shapes.includes(shape)) errors.push(`sealed classification missing miss_shape ${shape}`)
  }
  return errors
}

export { REQUIRED_KEYS, REQUIRED_MISS_SHAPES }

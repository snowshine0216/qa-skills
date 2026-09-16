// Pure: markdown Save-As steps for an exclusive clone (S2.2).
// S2.4 reuses this; there is no browser I/O here.
export const REQUIRED_CLONE_COMPONENTS = ['object_id', 'title']

const HEX_OID = /^[0-9A-Fa-f]{32}$/

function baseName(base) {
  return typeof base === 'string' ? base : (base?.name ?? '')
}

function isHexOid(value) {
  return typeof value === 'string' && HEX_OID.test(value)
}

function openInstruction({ base, sourceObjectId, folderPath }) {
  if (isHexOid(sourceObjectId)) return `Open the source object by oid ${sourceObjectId}.`
  return `Open the source object by exact name "${baseName(base)}" inside ${folderPath}.`
}

/** Pure: File → Save As recipe titled exactly `alias`, verifying title + object_id. */
export function buildCloneCreationSteps({ alias, base, sourceObjectId, folderPath }) {
  return [
    openInstruction({ base, sourceObjectId, folderPath }),
    `File → Save As into ${folderPath} with name exactly ${alias}.`,
    'Save.',
    'Open the saved copy.',
    'Read the 32-hex oid from the URL.',
    `Report components title (observed_value = ${alias}) and object_id (observed_value = oid).`,
  ].join('\n')
}

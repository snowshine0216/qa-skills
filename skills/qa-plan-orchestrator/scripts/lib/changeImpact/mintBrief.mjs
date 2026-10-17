// PURE: drafter-facing mint brief listing Change-impact atoms.
export function renderMintBrief(atoms, { sourceContext } = {}) {
  if (sourceContext) return projectedMintBrief(atoms, sourceContext)
  const list = Array.isArray(atoms) ? atoms : []
  if (list.length === 0) {
    return [
      '# Change-impact mint brief',
      '',
      'No Change-impact findings minted from generator-visible GitHub. The heading will still be derived after draft.',
      '',
    ].join('\n')
  }
  const rows = list.map((atom) => `| ${atom.change_id} | ${atom.kind} | ${atom.subject} | ${atom.mint} |`)
  return [
    '# Change-impact mint brief',
    '',
    'Bind each atom to existing concrete behavior first. Multiple atoms may share one scenario when the evidence supports the same trigger and observable outcome. Add a standalone scenario only for a distinct trigger or oracle. Named-coordinate-drop may use a justified Out of Scope leaf that names that coordinate with `not-this-feature`, `unsupported-execution-unit`, or `operator-override`.',
    '',
    '| change_id | kind | subject | mint |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n')
}

function projectedMintBrief(atoms, context) {
  const rows=context.verifiedInputs.bindings.execution_projection.rows
  return [
    '# Change-impact mint brief', '',
    'Captured summaries are informational source context. They are not UI requirements or coverage proof. Preserve the reviewed requirements and dispositions below; never promote excluded clients or supporting context into execution.', '',
    'Captured atoms (informational only):',
    ...(atoms ?? []).map(atom=>`- ${JSON.stringify(atom)}`), '',
    'Reviewed requirements and scope:',
    ...rows.map(row=>`- ${JSON.stringify({row_id:row.row_id,disposition:row.disposition,contract:row.contract,supporting_context:row.supporting_context,reason:row.reason,required_coordinates:row.required_coordinates,coordinate_exclusions:row.coordinate_exclusions,planned_technical_checks:row.planned_technical_checks})}`), '',
  ].join('\n')
}

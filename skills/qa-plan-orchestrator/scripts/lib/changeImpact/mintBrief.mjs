// PURE: drafter-facing mint brief listing Change-impact atoms.
export function renderMintBrief(atoms) {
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

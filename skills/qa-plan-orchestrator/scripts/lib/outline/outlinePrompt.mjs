// Pure: the outline agent's prompt. It proposes structure only — no scenarios.
export function buildOutlinePrompt({ featureId, runDir, evidence, options, proposalPath }) {
  const items = evidence.map((item) => `- ${item.id} [${item.kind}]: ${item.text}`).join('\n') || '- none'
  return [
    `Propose the plan outline for ${featureId} (ADR 0037). Do NOT write scenarios.`,
    `Read the evidence under ${runDir} (coverage_brief.json, coverage_spine.json, context/).`,
    `Layers are fixed by code: the canonical layers${options.hasUi ? ' plus Platform, Upgrade, UI Responsive, Pendo' : ''}${options.optionalLayers.length ? ` (optional: ${options.optionalLayers.join(', ')})` : ''}.`,
    'Write JSON to the output file with this shape:',
    '{ "schema_version": 1,',
    '  "shared_setups": [{ "id": "SETUP-1", "object": "...", "role": "...", "starting_state": "..." }],',
    '  "subcategories": [{ "layer": "<canonical layer>", "title": "...", "intent": "<one line>", "evidence": ["<item id>"], "setups": ["SETUP-1"], "confidence": "high|low" }],',
    '  "empty_layer_reasons": { "<layer with no subcategory>": "<why not applicable>" } }',
    'Assign EVERY evidence item below to exactly one subcategory. Operator checks and XF patterns go under X-Func.',
    'Mark a subcategory "low" only when you are unsure it belongs; the operator will be asked.',
    '',
    'Evidence items:',
    items,
    '',
    `Output file: ${proposalPath}`,
  ].join('\n')
}

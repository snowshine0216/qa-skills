/**
 * Pure module: known MicroStrategy 26.07 product gaps catalog.
 * No I/O, no side effects.
 *
 * Paired with: skills/strategy-test/domain-skills/library/known-product-gaps.md
 * Keep ids identical in both files to prevent drift.
 */

/**
 * Authoritative catalog of known 26.07 product gaps.
 * Frozen to prevent accidental mutation.
 *
 * Each entry:
 *   id           — stable token, mirrors the .md catalog
 *   widget       — the widget type this gap affects (for executor self-matching)
 *   operation    — the operation that is absent/unexecutable
 *   summary      — one-sentence description of the gap
 *   confirm_hint — the SINGLE quickest check to confirm the gap still holds;
 *                  executor runs ONLY this one check (one screenshot) then stops
 *   ref          — path to the durable knowledge doc
 *   note         — (optional) scope/exclusion caveat to prevent over-blocking
 *                  sibling subtypes that do NOT exhibit the gap
 */
export const KNOWN_PRODUCT_GAPS = Object.freeze([
  {
    id: 'GAP-2607-SELECTOR-FORMAT-UI',
    widget: 'E/V FilterBox or Panel Selector',
    operation: 'format font/colour/border/fill',
    summary: 'E/V FilterBox and Panel Selector expose no per-control visual Format UI — their Format pane shows only Style and selection options, never font/colour/border/fill controls.',
    confirm_hint: 'Right-click the selector → Format (or use FORMAT menubar → Format Selected Container). Snapshot the left pane and run: document.querySelectorAll(\'[class*="font"],[class*="color"],[class*="border"],[class*="fill"]\').length — a result of 0 confirms the gap.',
    note: 'Applies ONLY to E/V FilterBox and Panel Selector subtypes. AM Selectors and Parameter Selectors DO expose per-node Text-and-Form formatting — do NOT block those; test them normally.',
    ref: 'skills/strategy-test/domain-skills/library/known-product-gaps.md',
  },
  {
    id: 'GAP-2607-AM-SELECTOR-MOVE-TO',
    widget: 'AM Selector inside a Selector Panel',
    operation: 'copy to / move to',
    summary: 'An AM Selector inside a Selector Panel has no "Copy to" / "Move to" — only in-place Duplicate is offered; the operation exists at page level on the sibling grid kebab, so this is missing widget-level wiring.',
    confirm_hint: 'Right-click the AM selector inside its Selector Panel and inspect the context menu. If neither "Copy to" nor "Move to" appears (only Duplicate), the gap is confirmed.',
    ref: 'skills/strategy-test/domain-skills/library/known-product-gaps.md',
  },
  {
    id: 'GAP-2607-GROUP-MOVE-TO',
    widget: 'freeform user group containing a selector',
    operation: 'move to (whole group)',
    summary: 'Whole-group "Move to" is absent for with-selector freeform groups — the group edge-click menu shows Duplicate and Copy to but no Move to when a selector is a member.',
    confirm_hint: 'Select the group (not an individual member) by clicking its edge/border. Open the group context menu and verify it contains Duplicate and Copy to but no "Move to" entry.',
    ref: 'skills/strategy-test/domain-skills/library/known-product-gaps.md',
  },
  Object.freeze({
    id: 'GAP-2607-REPORT-MAX-ROWS',
    widget: 'FILTER > Report Limits > Max rows',
    operation: 'set Max rows as a hard cap',
    summary: 'FILTER > Report Limits > Max rows control is absent / unusable as a hard cap.',
    confirm_hint: 'Open FILTER > Report Limits and confirm there is no named Max rows control; Report Properties Advanced Properties search for \'Max rows\' returning 0 rows confirms the gap.',
    check_kind: 'expected_absent',
    ref: 'skills/strategy-test/domain-skills/library/known-product-gaps.md',
  }),
  Object.freeze({
    id: 'GAP-2607-PROMPT-YEAR-RIGHTCLICK-FILTER',
    widget: 'Prompt Year',
    operation: 'right-click filter',
    summary: 'Prompt Year exposes no right-click Filter action — the filter operation is absent on that prompt control.',
    confirm_hint: 'Right-click the Prompt Year control and inspect the context menu; if no Filter action appears, the gap is confirmed.',
    check_kind: 'expected_absent',
    ref: 'skills/strategy-test/domain-skills/library/known-product-gaps.md',
  }),
  Object.freeze({
    id: 'GAP-2607-OBJECT-PROMPT-CART-AVAILABLE',
    widget: 'object-prompt cart Available list',
    operation: 'choose from Available list',
    summary: 'The object-prompt cart does not expose an Available list/control — the Available inventory surface is absent.',
    confirm_hint: 'Open the object-prompt cart and inspect the Available list/control; if Available is absent, the gap is confirmed.',
    check_kind: 'expected_absent',
    ref: 'skills/strategy-test/domain-skills/library/known-product-gaps.md',
  }),
])

const SEARCHABLE_ENTRY_FIELDS = Object.freeze([
  'text',
  'action',
  'expected',
  'expected_result',
  'selector_hint',
  'notes',
])
const GAP_2607_TOKEN = /\b(?:selectors?|filterbox|filter box|panel selector|am selector|parameter selector)\b/i

const searchableEntryText = (entry) => {
  if (typeof entry === 'string') return entry
  if (!entry || typeof entry !== 'object') return ''
  return SEARCHABLE_ENTRY_FIELDS.map((field) => entry[field]).filter((value) => typeof value === 'string').join('\n')
}

const searchableScenarioBody = (scenario) => {
  if (!scenario || typeof scenario !== 'object') return ''
  const topLevel = [scenario.title, scenario.operation]
  const entries = ['steps', 'setup_steps', 'checks']
    .flatMap((field) => Array.isArray(scenario[field]) ? scenario[field] : [])
    .map(searchableEntryText)
  return [...topLevel, ...entries].filter((value) => typeof value === 'string').join('\n')
}

/** Pure closed-vocabulary relevance gate for the GAP-2607 dossiers. */
export function scenarioNeedsGap2607(scenario) {
  return GAP_2607_TOKEN.test(searchableScenarioBody(scenario))
}

/**
 * Pure renderer: returns a compact markdown block instructing the executor to
 * check this list BEFORE exhaustively probing menu surfaces.
 *
 * @returns {string}
 */
export function renderKnownGapsBlock(scenario) {
  if (!scenarioNeedsGap2607(scenario)) return ''
  const gapRows = KNOWN_PRODUCT_GAPS.filter((gap) => gap.check_kind !== 'expected_absent').map(gap => {
    const lines = [
      `### ${gap.id}`,
      `- **Widget:** ${gap.widget}`,
      `- **Operation:** ${gap.operation}`,
      `- **Summary:** ${gap.summary}`,
      `- **Confirm hint:** ${gap.confirm_hint}`,
    ]
    if (gap.note) lines.push(`- **Applies only to / Note:** ${gap.note}`)
    lines.push(`- **Ref:** \`${gap.ref}\``)
    return lines.join('\n')
  }).join('\n\n')

  return `## Known Product Gaps — 26.07

**IMPORTANT: BEFORE exhaustively probing every menu surface (Context Menu, body right-click, LAYERS node, kebab, menubar), check the list below.**

If this scenario's target widget + operation matches a catalogued gap:
1. Run ONLY the single \`confirm_hint\` check for that gap.
2. Capture ONE confirming screenshot.
3. Record \`status: blocked\`, \`errors[].code: "PRODUCT_GAP"\`, and \`detail\` set to the exact gap id, e.g. \`"GAP-2607-SELECTOR-FORMAT-UI"\` (NOT the literal text \`"<gap id>"\`) — then **STOP**. Do not sweep every menu surface.
4. **Exception — do not auto-block a fixed gap:** If the confirm check shows the control NOW EXISTS (e.g. the Format pane now shows font controls, or Copy to now appears), the gap may be fixed in this build. Proceed to test it normally — a fixed gap is a real signal and must not be masked.
5. **Respect each gap's scope note.** A gap matches ONLY the widget subtypes named in its entry; if your scenario's widget is excluded by the note (e.g. an AM/Parameter selector under the Format-UI gap), do NOT block — test it normally.

${gapRows}
`
}

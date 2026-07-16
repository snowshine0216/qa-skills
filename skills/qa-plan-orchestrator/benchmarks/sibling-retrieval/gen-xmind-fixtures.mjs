// One-off generator for the benchmark's real .xmind binary fixtures (spec §9,
// plan Task 19). NOT invoked by run-eval.mjs, harness.mjs, or any test --
// this is a manual regeneration utility only, matching README.md's
// documented procedure.
//
// For each entry below it:
//   1. Encodes a small XMindMark outline into a real .xmind (ZIP) archive via
//      @markxmind/markxmind-core's parseXMindMarkToXMindFile, and writes the
//      bytes to attachments/<file>.xmind.
//   2. Immediately round-trips those exact bytes back through
//      parseXMindToXMindMarkFile and freezes that output as
//      attachments/<file>.xmind.md -- this is the expected
//      xmind_markdown_fixture catalog.json rows point at, so the frozen
//      value is always byte-identical to what the real converter produces
//      for the committed binary (never hand-written prose).
//
// Run with: node gen-xmind-fixtures.mjs   (from this directory)
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { parseXMindMarkToXMindFile, parseXMindToXMindMarkFile } from '@markxmind/markxmind-core'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ATTACHMENTS_DIR = join(__dirname, 'attachments')

const FIXTURES = [
  {
    file: 'bcin-8611-subscription-delivery-scheduling',
    xmindMark: `Recurring Bulk Export Subscription Delivery Scheduling
- Scheduling window configuration
    - Recurrence rule (daily, weekly, monthly) with a configurable start date
    - Delivery time window: earliest-start and latest-start bounds in the recipient's locale timezone
    - Blackout-date override so a holiday date skips that occurrence without disturbing the rest of the recurrence
- Bulk export subscription fan-out
    - A single scheduled bulk export subscription expands to one delivery job per recipient in the distribution list
    - Recipient-specific prompt answers are substituted per job so each delivered export reflects that recipient's saved answers
    - Failed deliveries retry inside the same delivery time window before rolling to the next scheduled occurrence
- Delivery confirmation and audit
    - Each delivery attempt is recorded with recipient, scheduled window, actual send time, and success/failure status
    - Subscription owners can view delivery history and manually re-trigger a single missed delivery without re-running the whole bulk export subscription
- Edge cases
    - Recurrence rule change mid-cycle applies starting from the next scheduled occurrence, never retroactively
    - Recipient added to the distribution list after the last run receives their first delivery on the next scheduled occurrence only
`,
  },
  {
    file: 'bcin-9100-crosstab-subtotal-placement',
    xmindMark: `Cross-Tab Pivot Subtotal Placement
- Subtotal position options
    - Above group: the subtotal row renders immediately above its group's first data row
    - Below group: the subtotal row renders immediately after its group's last data row (existing default behavior)
- Nested grouping behavior
    - Each grouping level gets its own independent above/below placement setting
    - Grand total placement is independent of per-level subtotal placement
- Cross-tab specific behavior
    - Row-axis subtotal placement and column-axis subtotal placement are configured independently
    - Collapsing a group hides its subtotal row only when the subtotal is placed below the group; an above-placed subtotal remains visible as a preview row
- Export and print parity
    - PDF and Excel export preserve the configured subtotal placement exactly as rendered in the dossier chapter
`,
  },
]

async function generateOne({ file, xmindMark }) {
  const arrayBuffer = await parseXMindMarkToXMindFile(xmindMark)
  const bytes = Buffer.from(arrayBuffer)
  const xmindPath = join(ATTACHMENTS_DIR, file + '.xmind')
  await writeFile(xmindPath, bytes)

  // Freeze the expected converted-Markdown output by round-tripping the
  // EXACT committed bytes back through the real converter -- never
  // hand-authored, so it can never drift from what convertXMindToMarkdown
  // will actually produce for this fixture.
  const roundTripped = await parseXMindToXMindMarkFile(arrayBuffer)
  const mdPath = join(ATTACHMENTS_DIR, file + '.xmind.md')
  await writeFile(mdPath, roundTripped, 'utf8')

  console.log(`wrote ${xmindPath} (${bytes.length} bytes) + ${mdPath} (${Buffer.byteLength(roundTripped, 'utf8')} bytes)`)
}

for (const fixture of FIXTURES) {
  await generateOne(fixture)
}

// The fix prompt templates, I/O edge: the shared rules (prompts/fix-rules.md) composed into the frame of each
// trigger (fix/prompt.mjs): scheduled session D (scheduled/prompts/session-d.md, scheduled.sh) and the interactive
// `run.sh fix` (prompts/fix-interactive.md, any session, any time). Both return the template, still to be filled.
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { withFixRules } from './prompt.mjs'

const SKILL = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
export const FIX_RULES_FILE = join(SKILL, 'prompts', 'fix-rules.md')
export const FIX_INTERACTIVE_FILE = join(SKILL, 'prompts', 'fix-interactive.md')
const SCHEDULED_PROMPTS = join(SKILL, 'scheduled', 'prompts')

const composed = async (framePath) => withFixRules(await readFile(framePath, 'utf8'), await readFile(FIX_RULES_FILE, 'utf8'))

export const readInteractiveFixTemplate = () => composed(FIX_INTERACTIVE_FILE)

/** promptsDir: the scheduled prompts folder (scheduled.mjs passes its own). */
export const readScheduledFixTemplate = (promptsDir = SCHEDULED_PROMPTS) => composed(join(promptsDir, 'session-d.md'))

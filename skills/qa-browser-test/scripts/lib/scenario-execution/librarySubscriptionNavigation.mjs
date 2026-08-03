// Pure, surface-scoped execution recipe and result interpretation for the Library 26.08
// subscription-list navigation check. Fixture-specific row checks deliberately do not
// match: an empty list proves navigation, but never proves a named owner's fixture exists.

const SURFACE = 'Library-SubscriptionList'
export const SUBSCRIPTION_NAVIGATION_CONTRACT_VERSION = 1
const NAVIGATION_ACTION = 'open the library subscription list'
const NAVIGATION_ORACLE = 'the subscription list renders without an authentication or environment error'
const PASS_ORACLES = new Set(['grid_headers', 'no_subscriptions'])
const REQUIRED_PHASES = ['before', 'action', 'final']

const normalizedIdentity = (value) => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

export function isLibrarySubscriptionNavigationScenario(scenario) {
  if (scenario?.v3?.surface !== SURFACE) return false
  const steps = Array.isArray(scenario.steps) ? scenario.steps : []
  return steps.length === 1 && steps.every((step) => (
    normalizedIdentity(step?.action) === NAVIGATION_ACTION
    && normalizedIdentity(step?.expected_result) === NAVIGATION_ORACLE
  ))
}

export function librarySubscriptionNavigationBlock(scenario) {
  if (!isLibrarySubscriptionNavigationScenario(scenario)) return ''
  return `\n\n## Library 26.08 subscription-list navigation

This is a navigation-only check. Do not substitute an owner-bound fixture-row assertion,
and do not use this empty-state oracle for a fixture-specific subscription scenario.

1. Normalize the viewport to **1400×900** and capture the **before screenshot**.
2. Dismiss at most one blocking message box or account overlay if one is visible.
3. Assert \`[data-feature-id="library-sidebar-subscriptions"]\` is visible and hit-testable.
4. Click it once, wait for settled content, and capture the **action screenshot**.
5. Pass when either the subscription grid headings are visible OR the visible text
   **No Subscriptions** is rendered, provided no authentication or environment error is visible.
6. If the first click does not settle, perform **one sidebar reset and one retry**, then stop.
   This cap overrides the generic recovery count below for this navigation step.
7. Capture the **final screenshot** after the terminal oracle.

Write \`subscription_navigation\` with \`contract_version: ${SUBSCRIPTION_NAVIGATION_CONTRACT_VERSION}\`,
\`surface: "${SURFACE}"\`,
\`scope: "navigation-only"\`, integer \`recovery_attempts: 0|1\`, and ordered
\`observations\` for \`before\`, \`action\`, and
\`final\`; every observation must cite its run-relative \`screenshot\`. The final observation
uses \`status: "pass"\` only with \`oracle: "grid_headers"\` or \`"no_subscriptions"\` and
explicit \`authentication_error_visible: false\` plus \`environment_error_visible: false\`.
Keep an earlier hidden-control observation as diagnostic evidence: the final valid oracle
is authoritative. Also write parseable \`started_at\` and \`completed_at\` values whose
difference is a **positive result timing span**.`
}

const validScreenshot = (observation) => (
  typeof observation?.screenshot === 'string' && observation.screenshot.trim().length > 0
)

const positiveTimingSpan = (result) => {
  const started = Date.parse(String(result?.started_at ?? ''))
  const completed = Date.parse(String(result?.completed_at ?? ''))
  return Number.isFinite(started) && Number.isFinite(completed) && completed > started
}

export function analyzeSubscriptionNavigation(result, { evidenceVerified = false } = {}) {
  const navigation = result?.subscription_navigation
  const applicable = navigation?.contract_version === SUBSCRIPTION_NAVIGATION_CONTRACT_VERSION
    && navigation?.surface === SURFACE && navigation?.scope === 'navigation-only'
  if (!applicable) return { applicable: false, valid: false, status: null }

  const observations = Array.isArray(navigation.observations) ? navigation.observations : []
  const phasesOrdered = observations.length === REQUIRED_PHASES.length
    && observations.every((observation, index) => observation?.phase === REQUIRED_PHASES[index])
  const byPhase = new Map(observations.map((observation) => [observation?.phase, observation]))
  const phasesComplete = REQUIRED_PHASES.every((phase) => validScreenshot(byPhase.get(phase)))
  const recoveryBounded = Number.isInteger(navigation.recovery_attempts)
    && navigation.recovery_attempts >= 0 && navigation.recovery_attempts <= 1
  const final = byPhase.get('final')
  const validPass = final?.status === 'pass'
    && PASS_ORACLES.has(final?.oracle)
    && final?.authentication_error_visible === false
    && final?.environment_error_visible === false
  const finalBlocked = final?.status === 'blocked'
  const valid = phasesOrdered && phasesComplete && recoveryBounded && evidenceVerified
    && positiveTimingSpan(result) && (validPass || finalBlocked)

  return {
    applicable: true,
    valid,
    status: validPass && valid ? 'pass' : 'blocked',
  }
}

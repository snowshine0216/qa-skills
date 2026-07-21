import { describe, it, expect } from 'vitest'
import { buildPhase4aBreakdown } from '../../lib/promptDrafting/phase4aBreakdown.mjs'

// Phase 4a draft fixture: 3 subcategories with 5 / 3 / 2 scenarios
const DRAFT_THREE_SUBCATS = `Feature QA Plan (FEAT-123)

- Authentication
    * <P1> Incorrect password blocks sign-in
        - Open the login page
            - Enter a valid username
                - Enter an incorrect password
                    - Click Sign in
                        - Inline password error appears
    * <P2> Valid credentials allow sign-in
        - Open the login page
            - Enter valid credentials
                - Dashboard loads
    * <P1> Password reset link is delivered
        - Click Forgot password
            - Enter registered email
                - Reset email arrives within 60s
    * <P2> Session expires after idle timeout
        - Log in
            - Idle for the configured timeout period
                - Re-authentication prompt appears
    * <P3> Concurrent sessions are handled gracefully
        - Log in on device A
            - Log in on the same account on device B
                - Observe session conflict behaviour
- Dashboard Display
    * <P1> Default metrics load on first open
        - Open the dashboard
            - Verify all metric tiles are rendered
    * <P2> Custom layout persists across page reloads
        - Rearrange metric tiles
            - Reload the page
                - Tile order is preserved
    * <P1> Filter controls update displayed data
        - Apply a date-range filter
            - Verify filtered data matches expectations
- Export Functionality
    * <P1> PDF export generates a valid document
        - Click the Export button
            - Select PDF format
                - Downloaded file opens without errors
    * <P2> CSV export includes all visible rows
        - Click the Export button
            - Select CSV format
                - Row count matches the on-screen table
`

describe('buildPhase4aBreakdown', () => {
  it('parses subcategories and scenarios from a Phase 4a draft fixture', () => {
    const rows = buildPhase4aBreakdown(DRAFT_THREE_SUBCATS, 60000)
    expect(rows).toHaveLength(3)
    expect(rows[0].subcategory).toBe('Authentication')
    expect(rows[0].scenario_count).toBe(5)
    expect(rows[1].subcategory).toBe('Dashboard Display')
    expect(rows[1].scenario_count).toBe(3)
    expect(rows[2].subcategory).toBe('Export Functionality')
    expect(rows[2].scenario_count).toBe(2)
  })

  it('distributes totalDurationMs proportionally to scenario counts; sum of estimates equals input within 1ms', () => {
    // 19m 48s = 1188000ms — mirrors BCDA-9155 Phase 4a wall-clock
    const totalDurationMs = 1188000
    const rows = buildPhase4aBreakdown(DRAFT_THREE_SUBCATS, totalDurationMs)
    const sum = rows.reduce((acc, r) => acc + r.estimated_duration_ms, 0)
    expect(sum).toBe(totalDurationMs)
    // Proportional ordering: 5 > 3 > 2 scenarios → durations descend accordingly
    expect(rows[0].estimated_duration_ms).toBeGreaterThan(rows[1].estimated_duration_ms)
    expect(rows[1].estimated_duration_ms).toBeGreaterThan(rows[2].estimated_duration_ms)
  })

  it('tolerates a draft with one subcategory (returns one row, full duration)', () => {
    const draft = `Feature QA Plan (FEAT-1)

- Login
    * <P1> Valid credentials allow sign-in
        - Open login page
            - Enter correct credentials
                - Dashboard appears
`
    const rows = buildPhase4aBreakdown(draft, 30000)
    expect(rows).toHaveLength(1)
    expect(rows[0].subcategory).toBe('Login')
    expect(rows[0].scenario_count).toBe(1)
    expect(rows[0].estimated_duration_ms).toBe(30000)
  })

  it('tolerates an empty or malformed draft (returns []; does not throw)', () => {
    expect(buildPhase4aBreakdown('', 60000)).toEqual([])
    expect(buildPhase4aBreakdown(null, 60000)).toEqual([])
    expect(buildPhase4aBreakdown(undefined, 60000)).toEqual([])
    expect(buildPhase4aBreakdown('# No bullets here\nJust plain text.', 60000)).toEqual([])
  })
})

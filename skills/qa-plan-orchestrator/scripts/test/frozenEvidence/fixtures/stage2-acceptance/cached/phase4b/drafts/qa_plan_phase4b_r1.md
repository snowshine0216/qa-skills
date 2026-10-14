# Feature QA Plan (__FEATURE_ID__)

- Core Functional Flows
    - Folder switching
        - <P0> Switch folder while search results are active under rapid repeat
            - Applies to: Library-Report/authoring
            - Risk refs: __RISK_ID__
            - With search results active, rapidly repeat the switch folder interaction
                - Typed oracle: state-transition; new folder contents render without an application error
- X-Func
    - Not applicable: folder switching does not interact with sort, filter, page-by, drill, export, prompt, or security filter
- Error Handling / Recovery
    - Recovery behavior
        - <P2> Recover after a folder render interruption
            - Applies to: Library-Report/authoring
            - Restore the interrupted render request
                - The selected folder contents render and the retry indicator disappears
- Regression / Known Risks
    - Existing folder browsing
        - <P2> Preserve ordinary folder browsing after the change
            - Applies to: Library-Report/authoring
            - Open a different folder without an active search
                - The ordinary folder contents render without a stale search result
- Compatibility
    - Supported authoring surface
        - <P2> Keep folder switching available on the supported report authoring surface
            - Applies to: Library-Report/authoring
            - Open the supported report authoring surface and switch folders
                - The selected folder contents render on the supported surface
- Security
    - Permission boundary
        - <P2> Keep inaccessible folder contents hidden during switching
            - Applies to: Library-Report/authoring
            - Switch to a folder the current account cannot access
                - An access message renders and no restricted folder item is displayed
- Performance / Resilience
    - Rapid interaction
        - <P2> Keep the folder tree responsive during repeated switching
            - Applies to: Library-Report/authoring
            - Repeat folder switching while the folder tree is loading
                - The folder tree remains responsive and the final selected folder renders
- Out of Scope / Assumptions
    - Frozen fixture scope
        - <P2> Record the fixture-only evidence boundary
            - Not an executable scenario: the fixture-only evidence boundary is deferred to the frozen manifest provenance.

## Pre-Requisites

Use the hash-verified fixture evidence and the Library report authoring surface.

EndToEnd omission rationale: this frozen non-user-facing fixture has no user journey surface.

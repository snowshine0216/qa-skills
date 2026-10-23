# Test Plan: BCIN-8171 Library Report object browser shows object information

Status: skeleton
Owner: xuyin · Release: 26.08 · Jira: BCIN-8171 · Design: <link or "no design">

<!-- PROTOTYPE for wayfinder ticket #1072. Snapshot 1 of 2: the skeleton. Throwaway. -->

## Context

The Library Report object browser gains a grid view that shows each object's **Type, Owner, Modified, Access**, with sorting, column show/hide saved per user, and the same information as Developer.
Surfaces: Library Report authoring (main) and consumption. Developer is the reference for parity.
Sources read: Jira story and comments, linked defects <keys>, knowledge articles <names>.

## Open questions

Answer here or in chat; answered items move to Assumptions.

1. Is the column-visibility choice saved per user, or per user and report?
2. Is Workstation (via Webstation) in scope, or Library only?
3. What should an unknown object subtype show: a generic "Unknown" label or the family name?

## Assumptions

- Developer is the source of truth for type and owner labels.
- Performance with very large folders (more than 5k objects) is not tested in this release (no stated threshold).

## Scope

In scope: grid view, the 4 metadata columns, sorting, column show/hide, Tree/Flat switch, search plus folder switch, parity with Developer.
Out of scope: repository administration, object editing from the browser, Workstation desktop.

## Risks

| Risk | Impact | Likelihood | Covered by |
| --- | --- | --- | --- |
| Type label wrong or a raw number for new or rare subtypes (MDX, Python query, prompt) | High | High | TC-05, TC-06, TC-07, TC-13 |
| Sort or folder state lost after navigation (child list, search, Tree/Flat) | High | Medium | TC-03, TC-04, TC-08 |
| Library and Developer show different information | High | Medium | TC-02 |
| Column preference leaks between users | Medium | Medium | TC-10 |
| Blank metadata makes sort order unstable | Medium | Medium | TC-09 |

## Coverage

| Source | Cases |
| --- | --- |
| AC1 Grid shows Type, Owner, Modified, Access | TC-01, TC-05, TC-06, TC-07 |
| AC2 Columns are sortable | TC-03, TC-09 |
| AC3 Column show/hide is remembered | TC-10 |
| AC4 Matches Developer | TC-02 |
| Linked defect <key>: unknown subtype shows a raw number | TC-13 |
| Risk: navigation keeps state | TC-04, TC-08 |
| Risk: errors keep the last good state | TC-11 |

## Cases

Format: `- TC-xx [P] title (surface / mode; automate: yes | no: reason)`

### E2E
#### Object selection journey
- TC-01 [P0] Browse metadata, add an object, apply and run the report (Library Report / authoring; automate: yes)
#### Developer parity
- TC-02 [P0] Type and Owner match Developer for the same folder (Library + Developer / authoring; automate: no: needs Developer)

### Functional
#### Navigation state
- TC-03 [P1] Parent sort comes back after opening an attribute's children (Library Report / authoring; automate: yes)
- TC-04 [P1] Search, then switching folder in the popup tree, loads the new folder cleanly (Library Report / authoring; automate: yes)
#### Type and subtype labels
- TC-05 [P1] Prompt shows its detailed subtype (Library Report / authoring; automate: yes)
- TC-06 [P1] Python query report shows "Python Query Report" (Library Report / authoring; automate: yes)
- TC-07 [P2] MDX folder, cube and dimension never show a numeric code (Library Report / authoring; automate: yes)
#### Sorting and preferences
- TC-09 [P2] Each column sorts blanks in a stable position (Library Report / authoring; automate: yes)
- TC-10 [P1] Column show/hide is kept for the same user only (Library Report / authoring; automate: yes)
#### Grid layout (UI responsive)
- TC-08 [P1] Empty folder keeps full column headers after Tree → Flat (Library Report / authoring; automate: yes)

### X-Func
#### Filter qualification
- TC-12 [P1] Filter on a midnight DateTime element runs correctly (Library Report / authoring + consumption; automate: yes)

### Error
#### State recovery
- TC-11 [P2] A folder without access keeps the last good folder, search and sort (Library Report / authoring; automate: no: needs ACL setup)

### Regression
#### Linked defects
- TC-13 [P1] An unknown subtype shows "Unknown object type", never a number (Library Report / authoring; automate: yes)

### Compatibility
- Platform: Chrome, Edge (latest). Upgrade: not applicable, new UI only.

### Accessibility
- Not applicable: the grid reuses the existing keyboard and screen-reader support. (Confirm in Open questions if unsure.)

### Security
- Not applicable: access rules are unchanged; TC-11 covers the access-denied path.

### i18n
- Not applicable: column titles reuse existing translated strings. (Confirm in Open questions if unsure.)

### Performance
- Not applicable: no stated threshold (see Assumptions).

### Out of scope
- See Scope.

Pendo: not applicable, no new tracked events.
<!-- Approve by changing Status to skeleton-approved, or say "approved" in chat. -->

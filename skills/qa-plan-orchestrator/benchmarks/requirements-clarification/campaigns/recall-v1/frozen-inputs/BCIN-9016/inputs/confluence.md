# Confluence Design Evidence — <REDACTED_SEALED>

- Source: [<REDACTED_SEALED>; Ability to see the <REDACTED_SEALED> on Library Grid Reports](<ATLASSIAN_URL_1>)
- Page ID: `6580633818`
- Space: Tec - PA - Applications - CTC (`TPAC`)
- Fetched via the approved `confluence` skill (`confluence read 6580633818 --format markdown`) on 2026-08-18.
- Render: Markdown; verified no collapsed `*wide<width>` code-block markers (four TypeScript fences retained their bodies).
- Children: none
- Comments: none
- Attachments listed on the page: `image-20260813-051832.png`, `image-20260812-051827.png`, `image-20260810-022756.png`, `image-20260810-085704.png` (CLI download returned 404; two of the four are inlined in the markdown body as Web screenshot and dossier-payload screenshot).

## 1. Introduction

Target release on the design header is **26.09**. Feature / SE owner / related designs / design contributors are blank template fields. UX Design is linked to Figma `Dashboard - Report Bottom Bar` at node `154-348`:

https://www.figma.com/design/jOYqUSF7Byweb9w9nSxFdz/Dashboard---Report-Bottom-Bar?node-id=154-348&t=<TOKEN_1>

Purpose / Design Assumption template prompts are unfilled. The only feature-specific requirement in this section is:

In Web, the top right-hand corner of a grid report shows the last time the report updated. Library does not. This feature adds that <REDACTED_SEALED>stamp on Library reports. A screenshot (`image-20260812-051827.png`) is attached as the Web reference.

## 2. Prerequisite

### 2.1 Components Ownership

Template only. No component owners are named.

### 2.2 Support

The environment checklist is present but every row is `incomplete`:

- VMWare (Internal Testing), Container
- MEP (MicroStrategy Enterprise Platform) — OnPrem
- MCE (AWS, Azure), VM
- MCE (GCP, Azure, AWS), Container
- Customer Managed Cloud (CMC), Container
- MCG FedRAMP (AWS), Container

No environment is marked in-scope or out-of-scope.

### 2.3 Engineer Branch

Template only. No branch name is recorded.

### 2.4 Feature Flag

Template reminder only. No flag key or default is named.

## 3. Design

### 3.1 Key UI Components

The implementation is described as intentionally simple and as following the existing data flow, in this order:

1. Accept `executionTime` from dossier data (screenshot `image-20260813-051832.png`)
2. Store it in the doc-view Redux slice
3. Expose it through a selector
4. Render it in the footer when present

There is no Android, iOS, Workstation, or <REDACTED_SEALED> subsection. The designed surface is **Library report footer** (parity intent vs Web grid top-right, Library placement is footer).

#### A. Extend the dossier payload type

File: `production/src/types/types.ts`

`DossierDataDefinition` gains optional `executionTime?: number` alongside existing `showBaseViewInLibrary?: boolean`. Purpose: the frontend data model accepts an optional `executionTime` field from the backend dossier response.

#### B. Add executionTime to the doc-view store and update action

File: `production/src/store/doc-view-slice/doc-view-slice.ts`

`DocViewDefinition` initial state sets `executionTime: undefined`. Reducer `updateExecutionTime` assigns `state.executionTime = action.payload`. Purpose: execution time is Redux-managed document-view state, consumed like other dossier metadata.

#### C. Populate the store during dossier bulk updates

Same slice file. Inside the existing `batch(...)` dossier refresh, the design dispatches `updateExecutionTime(dossierData.executionTime)` alongside `updateDossierData` and `updateShowBaseViewInLibrary`. Purpose: every bulk dossier refresh synchronizes the latest server execution time into Redux.

#### D. Expose and render execution time in the footer

Files:

- `production/src/store/doc-view-slice/doc-view-selector.ts`
- `production/src/components/report-footer/report-footer.tsx`

Selector `selectExecutionTime` reads `docViewSlice.executionTime`. The footer uses `useSelector(selectExecutionTime)`. When `executionTime` is truthy:

- Format with `moment.unix(executionTime).locale(i18n.language).format('L LTS')` (Unix seconds, active locale, localized date + time)
- Return i18n key `rowsColsStatusWithTime` with `numRows: dataRows || 0`, `numCols: dataCols || 0`, and `time: formattedTime`

When `executionTime` is missing, the footer falls back to the existing `rowsColsStatus` text (row/column counts without time).

### 3.2 Shared Components Design

Template only: “Reusing existing RC Components; create new shared components.” No new shared component is named.

### 3.3 Non-functional Requirements

§3.3.1 Security, §3.3.2 Performance & Stability, §3.3.3 Accessibility, §3.3.5 Embedding SDK, §3.3.6 Internationalization, and §3.3.7 OSCAR are empty template prompts.

§3.3.4 MicroStrategy Application Feature is the template line “Review Application Components Control and Library Application Theme impact” with no feature-specific notes.

§3.3.8 Pendo: “The frontend features should be reviewed for Pendo.”

The footer formatting (`i18n.language`, `L LTS`, `t('rowsColsStatusWithTime')`) is the only internationalization contract in the design; it lives in §3.1.D, not in §3.3.6.

## 4. API Design

The API table is the engineering-template example (`POST /library/books`, `DELETE /library/books`). It is **not** a <REDACTED_SEALED> API. No child API pages exist.

The actual payload contract is the existing dossier response field `executionTime?: number` consumed in §3.1. No new REST endpoint, request method, or public/private API access change is specified.

## 5. Testing

### 5.1 Testing Suggestions

Empty. No design-provided scenario table.

### 5.2 Unit Test & Automation

Empty. No unit/automation cases, session-timeout notes, or error-handling table.

## 6. Discussion

Template only. No recorded design decisions beyond the §3.1 data-flow description.

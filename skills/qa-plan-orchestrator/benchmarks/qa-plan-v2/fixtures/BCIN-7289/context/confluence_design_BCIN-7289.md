# Confluence Design: BCIN-7289
## Use Embedding Report in Workstation Plugin

**Source**: https://microstrategy.atlassian.net/wiki/spaces/TPAC/pages/5949096102/BCIN-7289+Use+Embedding+report+in+Workstation+Plugin  
**Page ID**: 5949096102  
**Target release**: 26.04  
**Feature**: BCIN-7289  
**Design Status**: Design Drafted / Review in Progress  
**UX Design (Figma)**: https://www.figma.com/design/gzj8mez8AnHHm0u9tFJvFx/Report-enhancement?node-id=11-607  
**Related Designs**: F43445 (Consolidate Dashboard Editor in Library and Workstation)  

---

## 1. Introduction

### 1.1 Purpose / Requirements

Report authoring exists in both Library and Workstation today. Although most code is shared via `react-report-editor`, there are discrepancies:
1. Workstation has unique functionality: convert to cube/datamart, export pdf/excel, etc.
2. Workstation uses a legacy prompt editor and lacks a Cancel button during initial loading.
3. New prompt enhancements require separate effort in Workstation vs. Library.

**Goal**: Consolidate the report editor in Workstation and Library Web so Library changes take effect on Workstation automatically. Achieved by embedding Library Report Authoring via iFrame/Embedding SDK into the Workstation plugin — analogous to how the Dashboard editor was consolidated in F43445.

### 1.1.1 Design Assumptions & Scope

- Solution reuses iFrame Embedding SDK (same as dossier plugin)
- From 26.04, stop auto-upgrading `react-report-editor` module in Workstation
- Scope of embedding report authoring in authoring mode is limited to Workstation only (enforced by checking window origin); public API will throw errors for other platforms

### 1.2 Deployment Type Support

| Deployment Offer | Type | In Scope | Default |
|-----------------|---------|----------|---------|
| MCE (AWS/Azure) | VM | Yes | Enabled |
| MEP (OnPrem) | OnPrem | Yes | Enabled |
| MCG FedRAMP (AWS) | Container | Yes | Enabled |
| MCE (GCP/Azure 2024) | Container | Yes | Enabled |
| VMware Tanzu (Internal) | Container | Yes | Enabled |
| Customer Managed Cloud (CMC) | Container | Yes | Enabled |
| MCP | VM | Yes | Enabled |

---

## 2. Design

### 2.1 System Design

#### 2.1.1 Original Report Editor Design

Library and Workstation both build on `react-report-editor`. Key Workstation divergences:
- Workstation-unique: convert to cube/datamart, export PDF/Excel
- Legacy prompt editor in Workstation (vs. modern Library prompt)
- Missing Cancel button during initial loading in Workstation

#### 2.1.2 New Workflow

Adopts iFrame embedding approach (same as new Dossier plugin, F43445). Embeds Library Report Authoring page inside Workstation plugin via iFrame.

**New Structure**: Workstation plugin = iFrame host → embeds Library report authoring page

### 2.2 Components

**Embedding Structure Reference**: Iframe Embedding SDK Knowledge Sharing  
Workstation plugin = "Customer's JS" in the embedding diagram.

Three implementation areas:
1. **Update Embedding SDK** to support embedding a report Authoring page + provide common SDKs
2. **Embed Report in Workstation Plugin** + provide corresponding APIs
3. **Migrate Workstation functionalities to Library** + update functions based on Platform

---

#### 2.2.1 Embedding SDK Changes

New support for embedding in authoring mode (previously unsupported):

1. Add entry in `EmbedPageManager`
2. Add a new page type: `EmbedReportAuthoring`
3. Add a new service: `ReportAuthoringService` — provides common functions
4. Add JSON schema validation: `jsonSchema/embedReportAuthoringProps.schema.json`

**Scope limit**: Origin check enforces Workstation-only. Using `EmbedPageManager` from other origins throws an error.

##### 2.2.1.1 Public Functions in ReportAuthoringService

| Function | Usage | Notes |
|----------|-------|-------|
| `deleteDossierInstance` | Delete Report Instance | Same as dossier |
| `_closeWorkstationReportAuthoring` | Handle Workstation close event | |
| `cancelLoadingAndShowErrorDialog` | Error handling for session out / initial loading | |
| `_getAuthoringPageState` | Get Page state | May not be useful |

##### 2.2.1.2 Sample Code
Sample code provided in design for embedding a report in Workstation (JS).

---

#### 2.2.2 Workstation Plugin Changes

The Workstation plugin uses React App to render. The embedding adds a new render pathway:

**Condition**: `Web version >= 26.04 AND preference = new editor` → load embedding script, do NOT mount classic editor (React app); otherwise → use classic editor.

**Two separate windows** registered in Workstation — one for classic editor, one for embedding editor — to isolate different menu categories.

##### 2.2.2.1 Run Different Solution Based on Condition

- Checked before React app is mounted
- Embedding script loaded and executed for new path
- Classic React app skipped entirely when embedding path active

##### 2.2.2.2 Embed Implementation (Edit Report Example)

APIs in config for Library to invoke Workstation functions:

| Function/Event | Usage | Notes |
|---------------|-------|-------|
| `onWorkstationDossierAuthoringClosed` (Event) | Close Report Window | Reuses dossier registered event; Library fires on goBack, goHome, exitEditMode |
| `errorHandler` (SDK) | Normal error handler (Workstation error dialog) | Only handles errors caught by report-editor |
| `getUserComments` (SDK) | Open user comments dialog | |
| `openObjectEditor` (SDK) | Open object editor | |
| `openObjectProperties` (SDK) | Open object properties dialog | |
| `openSaveAsDialog` (SDK) | Open save as dialog | |
| `closeWindow` (SDK) | Close Report window | |
| `setWindowTitle` (SDK) | Set window title | |

##### 2.2.2.3 Workstation.json Changes

New embedding editor does NOT have FORMAT and VIEW menu categories. Solution: register two windows in Workstation — old window for classic editor (with FORMAT/VIEW), new window for embedding editor (without).

Menu command mapping (classic → embedding):

| Classic Item | Embedding Item | Difference |
|-------------|---------------|------------|
| `newReport` | `newEmbeddingReport` | `canExecute`, `isVisible` |
| `newSubsetReport` | `newEmbeddingSubsetReport` | `canExecute`, `isVisible` |
| `newReportWithApplication` | `newEmbeddingReportWithApplication` | `canExecute` |
| `createNewReportFromMenu` | `createNewEmbeddingReportFromMenu` | `isVisible` |
| `createNewSubsetReportFromRMC` | `createNewEmbeddingSubsetReportFromRMC` | `isVisible` |
| `editReport` | `editEmbeddedReport` | `isVisible` |
| `saveReport`, `saveReportAs`, `setAsTemplate`, `unsetAsTemplate`, `exportReportExcel`, `exportReportPDF`, etc. | N/A (no embedding equivalents; remain on classic window) | |

**Performance Note**: Both classic and embedding bundles are loaded in the same plugin (since one plugin). Classic bundles are included even when using embedding path, but bundles are local to Workstation so performance impact is minimal.

**Alternative Considered (Rejected)**: Separate plugin for embedding. Problem: user may connect to 2 environments simultaneously (one < 26.04, one >= 26.04) and would need both plugins, causing duplicate File menu entries.

---

#### 2.2.3 Create / Edit Context

All creation/edit paths use dynamic embedding URL parameter changes.

**File Menu Create Flows**:

| Entry Point | Command | Context | Notes |
|------------|---------|---------|-------|
| File > New Intelligent Report | `new-subset-report` | No extra context | `isSubset=true`, needs default subset id + cube id |
| File > New Report | `new-report` | No extra context | Needs default report id |
| Dataset > New Intelligent Report | `new-subset-report` | No extra context | `isSubset=true`; cube info from `workstation.selectedObject` |
| Dataset > New Report (Mdx cube) | `new-subset-report` | From `selectedObjects` | First object is MDX cube (DssTypeFolder virtualType=CUBE or QUERY CUBE) |
| Report + Template/Cube/Mdx | `new-report` | Detail info in extra context | |
| Python query & FFSQL | `new-report` | Different context | Special handling for create route to support editing existing report |
| Link drill in/out | Uses Library drill behavior (in-page) | | Opens in same window; confirm dialog behavior |
| Link to a Report/Document/Dashboard | Change hash route from create to edit | | Fix: classic editor did not support save of drilled report |

**Sources for context**: Create from Template, Cube Report, Mdx Source — reuse existing workflow from `web-dossier`.

---

#### 2.2.4 Library Updates

##### 2.2.4.1 Render
Renders in Workstation style by setting `appHost` to `Workstation`. Report renders as if it's a Workstation report.

##### 2.2.4.2 Override Library Functions

Library's `ReportEditorWrapper` provides functions/state for `report-editor`. Workstation plugin provides overrides via `reportProps`:

| # | Property | Handler in Web-dossier | Note |
|---|----------|----------------------|------|
| 1 | `onViewObjectProperties` | `handleViewObjectProperties` | Wrap params → open Workstation dialogs |
| 2 | `onEditObject` | `handleEditObject` | |
| 3 | `convertToDataMart` | `handleConvertToDataMart` | |
| 4 | `convertToCube` | `handleConvertToCube` | |
| 5 | `ffsqlFn` | `handleEditorFn` | |
| 6 | `pythonFn` | `handleEditorFn` | |
| 7 | `drillFn` | N/A | Same as Library; opens in same tab for now |
| 8 | `openReportLink` | `handleLinkFn` | Open another report editor / dashboard editor window |
| 9 | `onCancelFromTemplate` | `handleClose` | Close window and delete instance |
| 10 | `onError` | `handleWorkstationError` | Opens a Workstation error dialog |
| 11 | `isGeneratedReport` | (not normal/ffsql report) | Used when saving: if true, uses save-as |

**Architecture principle**: Workstation Plugin provides only simple functions that interact with Workstation's native features. Plugin logic is moved to Library.

Two communication patterns:
1. **Via MsgRouter/Event** (example: getUserComments): Plugin defines function in config → Library calls via `msgRouter`
2. **Via EmbeddedAPI/Public API** (example: closeWindow): Library adds API → exposes in embedding → Plugin calls Embedding API

**Important technical note**: Report is bundled in `dossier-common`. Its global state (`reportAppProxy`, `mstrAppProxy`, `ReportModule`) is only available in `dossier-common`. When `closeWindow` is called from Plugin, it runs in `dossier-sdk` bundle where report state is empty. Actions that need current report state must cache contexts and re-connect them.

---

#### 2.2.5 UI / Behavior Differences

After embedding, the new editor differs from classical editor:

| Aspect | Embedding Plugin | Legacy Plugin |
|--------|-----------------|---------------|
| Second-level menus | Format and View Category items moved to second level | Top-level menu items |
| Confirm dialog | Library style | Workstation style |
| Cancel button during initial loading | Available (Library) | Not available |
| Error dialogs (errors not handled by MOJO/report-editor) | Missing (Library handles) | Available |
| Font | Library font | Workstation font |
| Other components | Library components (may differ visually) | Workstation components |
| Property dialog | Library style | Workstation window |

---

## 4. Testing (From Design Doc)

### Functional Change Areas

**Menus**:
- `save` → shows user comments dialog
- `save as` → uses Workstation save as dialog
- `set/unset as template` → shows user comments dialog
- `save as theme` → privilege & feature flag changes moved from Workstation to Library

**Close btn / Close Window**:
1. Confirm dialog if document has changes
2. Delete report instance after close

**Convert to cube / datamart**:
1. Library-style confirm dialog used

**Actions**:
- **Link drill**: Opens new created report in same Window (for now); also fixes classic editor's missing save-drilled-report support
- **Link to a Report/Document/Dashboard**: Link from / to report
- **Open report in Python / SQL editor**
- **Edit using context menu**
- **New report by click + icon**
- **New subset report from dataset**
- **New report / subset / free form SQL / Python query report from Workstation main menu**

**Error Handling**:
1. When caught in Mojo/report editor → OK → dismiss error dialog → same behavior as before
2. When caught in Library → OK → close the editor dialog (Library style)

---

## 3. Non-functional Requirements

### 3.1 Security
- Feature impacts data in transit (Library↔Workstation iFrame communication)
- New APIs introduced that process user-supplied data
- Feature APIs require user authentication
- Embedding SDK enforces Workstation-only by origin check

### 3.13 Feature Flag
- New Workstation preference toggles between classic and new embedding editor
- Condition: `Web version >= 26.04 AND preference = new editor`
- Default: Enabled (new editor when version gate is met)
- Version check removed for cube report creation on older servers (BCIN-7803)

---

## Summary of Key Testable Behaviors

1. **Preference toggle**: New Workstation preference to enable/disable new embedding editor
2. **Version gate**: Web version < 26.04 → falls back to classic editor regardless of preference
3. **New window registration**: Two windows in Workstation; correct window selected based on condition
4. **Create flows** (all entry points): blank report, subset/intelligent cube report, template-based, Mdx cube, Python/FFSQL
5. **Edit flow**: double-click, context menu edit, link drill
6. **Save flows**: save (user comments), save as (Workstation dialog), set/unset as template, save as theme
7. **Close/discard**: confirm dialog when unsaved changes; no dialog when saved; delete instance on close
8. **Convert to cube / to datamart**: Library-style confirm dialogs
9. **Menus**: View/Format absent in new editor; second-level menu items for Format/View
10. **i18n**: All new strings translated in all supported locales
11. **Error handling**: Mojo errors (dismiss → continue) vs. Library errors (dismiss → close)
12. **Session expiry**: Meaningful error + session recovery
13. **Link/drill**: target report opens in running mode; link drill opens in same window
14. **Privileges**: set-as-template, save-as-theme privileges respected
15. **Older server compatibility**: Falls back gracefully when Library < 26.04
16. **Performance**: Blank report creation time parity with 26.03 baseline
17. **Security**: Origin check prevents embedding in non-Workstation contexts

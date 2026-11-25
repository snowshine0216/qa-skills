---------------------------- MODULE BCIN6386Formal ----------------------------
(* BCIN-6386 fixture: the "x" setting as a feature module on the report-editor base. *)
EXTENDS ReportWorkingInstance

\* A removal from the report: the object leaves the grid and Report Objects.
RemoveFromReport(u) == TRUE

-----------------------------------------------------------------------------
\* Feature rules

\* INV_XRemovesOnlyFromGrid (C2, AC1): with the setting on remove-from-grid, "x" leaves Report Objects
\* as they were.
INV_XRemovesOnlyFromGrid == TRUE
\* INV_RemoveFromReportGone (AC2): an object removed from the report is gone from Report Objects.
INV_RemoveFromReportGone == TRUE
\* INV_UndoRestores: Undo after a grid removal brings the object back.
INV_UndoRestores == TRUE
INV_NoXWithoutPrivilege == TRUE
\* INV_GridMatchesReport: every grid object is a report object.
INV_GridMatchesReport == TRUE

\* Reach targets (meant to break: the shortest path to each combination).

\* Q2: report mode with "x" offered on a grid object.
REACH_ReportModeX == TRUE
\* REACH_SettingChangedMidEdit (Align 6): the setting changes in another tab while you edit.
REACH_SettingChangedMidEdit == TRUE
=============================================================================

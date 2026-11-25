------------------------ MODULE ReportWorkingInstance ------------------------
(* Fixture: the report-editor base, rule comments only. *)

TypeOK == TRUE

-----------------------------------------------------------------------------
\* Rules the reader agrees to (base invariants; feature modules add their own)

\* INV_LIVE: in a live editor the grid shows the current definition.
INV_LIVE == TRUE
\* INV_NOLOSS: leaving the editor never drops your edits without asking.
INV_NOLOSS == TRUE
\* INV_ASK: "Do you want to save your report?" appears only when something would be lost.
INV_ASK == TRUE
\* INV_CONSUME: consumption shows the saved template and filters.
INV_CONSUME == TRUE
=============================================================================

# BCDA-11479 nearby-split reproduction equivalence

Customer-complaint contract: Transaction Conditions **configuration editor**
on a transactional **grid**. Action Required Filter On lists only Advanced
Expression; Action Disable lists the grid columns. Surface is authoring;
objectKind is grid.

In-house observation: Presentation-mode **consumption** of document
`03. Approval Screen V1`. Submit after setting Approval Status to Reject
highlights the whole Approval Comments column. Surface is consumption;
objectKind is field-group. That is a nearby control, not the customer fixture.

Load-bearing dimensions:

- `vizType`: match or adjacent — editor grid vs repeating field layout
- `slots`: adjacent — empty editor slots vs field-group cells
- `filtersAndParameters`: Required Filter On vs Submit after Reject
- `target`: Transaction Conditions editor vs Presentation-mode document
- `customerSymptom`: Required Filter On empty vs whole-column Submit highlight
- `surface`: mismatch — authoring vs consumption
- `objectKind`: mismatch — grid vs field-group

Outcome: `nearby-split`. This is not a customer reproduction and cannot start
diagnosis-only RCA. The live action remains the editor action (Required vs
Disable), not Presentation-mode Submit.

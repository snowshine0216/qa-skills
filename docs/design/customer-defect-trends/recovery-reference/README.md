# Customer Defect Trends restored-C reference

This is a portable, sanitized derivative of the reviewed 2026-09-11 prototype.
It freezes the accepted investigation structure for later stage comparisons:

1. ticket queue;
2. selected ticket;
3. Customer issue;
4. Introducing change;
5. Affected artifact;
6. Applicable tests;
7. Investigation;
8. Learning action; and
9. supporting evidence and proposed-action areas.

Open `index.html` through a local static server. The records are deliberately
small prototype fixtures, not the live 942-record population or raw CQT corpus.
Later production facts must not rewrite these bytes. Design changes require a
new manifest revision and review while retaining this revision.

The manifest binds each selected source to this derivative, the accepted
requirements and the font licence. `app.mjs` removes A/B navigation and embeds
only the reviewed C sample needed for visual comparison. It does not claim that
the production dashboard implements the workflow.

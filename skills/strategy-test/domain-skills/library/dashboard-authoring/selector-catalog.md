**Purpose:** Durable notes for selector catalog on library.
**Related:** [./README.md](./README.md)

## DossierItem card titles carry a leading zero-width char; match cards with includes(), never startsWith().

```text
const items=[...document.querySelectorAll('.mstrd-DossierItem')]; const card=items.find(e=>(e.textContent||'').includes('BaseReport')); card.querySelector('.mstrd-DossierItem-selectionMask').click();
```

Evidence: In Favorites/Home tile view, .mstrd-DossierItem textContent begins with an invisible leading character (zero-width, U+200B-class) so el.textContent.trim().startsWith('BaseReport') returns FALSE even though the visible title is 'BaseReport'; el.textContent.includes('BaseReport') returns TRUE. Also, eval .click() on .mstrd-DossierItem-selectionMask did register selection reliably (3-item selection formed and the batch completed) once the correct card was located.

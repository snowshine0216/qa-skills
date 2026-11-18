// Shared <dialog> helpers for the evidence and units dialogs.

// A click on the dialog element outside its box is a click on the backdrop (not its padding).
export const onBackdrop = (dialog, e) => {
  if (e.target !== dialog) return false;
  const box = dialog.getBoundingClientRect();
  return e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
};

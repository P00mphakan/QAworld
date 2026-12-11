/**
 * Polyfills `closedby="any"` light-dismiss backdrop click on <dialog> for Safari / older browsers.
 */
export function attachDialogBackdropFallback(dialog: HTMLDialogElement): () => void {
  const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
  if (supportsClosedBy) {
    return () => {};
  }

  const onClick = (e: MouseEvent) => {
    if (dialog.getAttribute('closedby') !== 'any') return;
    if (e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;
    if (!inside) {
      dialog.close();
    }
  };

  dialog.addEventListener('click', onClick);
  return () => {
    dialog.removeEventListener('click', onClick);
  };
}

/** An element that the page must have. */
export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

export function openOverlay(id: string): void {
  $(id).classList.add('open');
}
export function closeOverlay(id: string): void {
  $(id).classList.remove('open');
}
export function anyOverlayOpen(): boolean {
  return document.querySelector('.overlay.open') !== null;
}

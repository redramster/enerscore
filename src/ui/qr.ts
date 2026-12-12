import { $, closeOverlay, openOverlay } from './dom';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * The address that the QR code holds. In development the page address on the computer
 * is localhost, which an iPad cannot open, so the dev server supplies the computer's
 * address on the local network.
 */
function appAddress(): { address: string; localOnly: boolean } {
  if (__DEV_ADDRESS__) return { address: __DEV_ADDRESS__, localOnly: false };
  return { address: location.origin + location.pathname, localOnly: LOCAL_HOSTS.includes(location.hostname) };
}

export function initQrDialog(): void {
  $('qrBtn').addEventListener('click', async () => {
    const { address, localOnly } = appAddress();
    $('qrAddrText').textContent = address;
    $('qrLocalNote').hidden = !localOnly;
    openOverlay('qrDlg');
    // The QR library loads on first use, so it does not slow the start of the app.
    const QRCode = await import('qrcode');
    const canvas = $<HTMLCanvasElement>('qrCanvas');
    await QRCode.toCanvas(canvas, address, { width: 440, margin: 2, errorCorrectionLevel: 'M' });
    // The library sets the size of the canvas in its style. The stylesheet owns the size on screen.
    canvas.style.width = canvas.style.height = '';
  });
  $('qrClose').addEventListener('click', () => closeOverlay('qrDlg'));
  $('qrDlg').addEventListener('pointerdown', e => {
    if (e.target === $('qrDlg')) closeOverlay('qrDlg');
  });
}

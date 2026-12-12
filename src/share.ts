/** What the device offers for handing a file to the user. */
export type DeliverEnv = {
  touch: boolean;
  canShare(file: File): boolean;
  share(file: File): Promise<void>;
  download(blob: Blob, name: string): void;
};

/**
 * Hands a file to the user. On iPad the share sheet offers Files, AirDrop and mail.
 * A computer has no useful share sheet for files, so it downloads.
 */
export async function deliver(blob: Blob, name: string, env: DeliverEnv): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (env.touch) {
    const file = new File([blob], name, { type: blob.type });
    if (env.canShare(file)) {
      try {
        await env.share(file);
        return 'shared';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
        // The browser refuses to share when the tap was too long ago. A download needs no recent tap.
      }
    }
  }
  env.download(blob, name);
  return 'downloaded';
}

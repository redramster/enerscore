/**
 * Decides when the page reloads to show a new version of the app. A reload in the
 * middle of drawing would interrupt the user, so it waits for the list of scores.
 */
export class UpdateGate {
  private ready = false;
  private done = false;
  private installed: boolean;

  /** hadCopy: the page loaded from an offline copy, so a change of the copy is a new version. */
  constructor(
    private readonly reload: () => void,
    private readonly idle: () => boolean,
    hadCopy: boolean,
  ) {
    this.installed = hadCopy;
  }

  /** The browser switched the page to a new offline copy. */
  newVersionActive(): void {
    if (!this.installed) {
      // The first copy matches the page that is already open.
      this.installed = true;
      return;
    }
    this.ready = true;
    this.idleNow();
  }

  /** The user is on the list of scores. */
  idleNow(): void {
    if (!this.ready || this.done || !this.idle()) return;
    this.done = true;
    this.reload();
  }
}

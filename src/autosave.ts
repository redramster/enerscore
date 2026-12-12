/** Writes the open score a short time after the last change, so a burst of changes is one write. */
export class Autosaver<T> {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending = false;

  constructor(
    private readonly source: () => T | null,
    private readonly write: (value: T) => Promise<void>,
    private readonly delayMs = 1000,
    private readonly failed: (err: unknown) => void = () => {},
  ) {}

  schedule(): void {
    this.pending = true;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delayMs);
  }

  /** Writes now if a change waits. Used when the page becomes hidden, because the browser may not give more time. */
  async flush(): Promise<void> {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (!this.pending) return;
    this.pending = false;
    const value = this.source();
    if (value === null) return;
    try {
      await this.write(value);
    } catch (err) {
      // The browser refused the write (private mode, storage full).
      this.failed(err);
    }
  }
}

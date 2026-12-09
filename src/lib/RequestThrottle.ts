/**
 * Spaces out requests so that consecutive calls to `wait()` resolve at least `intervalMs` apart,
 * even when many callers wait concurrently.
 */
export class RequestThrottle {
  private nextSlot = 0;

  constructor(private readonly intervalMs: number) {}

  async wait(): Promise<void> {
    const now = Date.now();
    const slot = Math.max(now, this.nextSlot);
    this.nextSlot = slot + this.intervalMs;

    if (slot > now) {
      await new Promise((resolve) => setTimeout(resolve, slot - now));
    }
  }
}

// iOS kills a page that uses too much memory without firing any event, then
// reloads it. So the running page keeps a marker in localStorage and removes
// it when it is hidden or closed normally. A marker still there on the next
// load means the last page died in front of the player.
const KEY = "duniya:running";

export function createCrashMarker({
  storage = globalThis.localStorage,
  now = Date.now,
} = {}) {
  let state: { startedAt: number; seenAt: number } | null = null,
    paused = false;
  const write = () => {
    try {
      storage.setItem(KEY, JSON.stringify(state));
    } catch {
      // storage blocked or full
    }
  };
  return {
    /** Details the previous page left behind if it died, else null. */
    takePrevious() {
      try {
        const left = JSON.parse(storage.getItem(KEY)!);
        storage.removeItem(KEY);
        return left;
      } catch {
        return null;
      }
    },
    start(details: { stage?: string } = {}) {
      state = { ...details, startedAt: now(), seenAt: now() };
      write();
    },
    /** Record what the page is doing, and that it is still alive. */
    update(details: Partial<{ stage: string } | { quality: string }> = {}) {
      if (!state) return;
      Object.assign(state, details, { seenAt: now() });
      if (!paused) write();
    },
    /** The page is hidden or closing: being killed now is not a crash. */
    pause() {
      paused = true;
      try {
        storage.removeItem(KEY);
      } catch {
        // storage blocked
      }
    },
    resume() {
      paused = false;
      this.update();
    },
  };
}

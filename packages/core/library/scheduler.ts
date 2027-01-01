export function scheduler(run: () => Promise<void>, now = Date.now) {
  let sleeping = false,
    busy = false,
    last = -Infinity;
  async function sync(force = false) {
    if (sleeping || busy || (!force && now() - last < 1800000)) return;
    busy = true;
    last = now();
    try {
      await run();
    } finally {
      busy = false;
    }
  }
  return {
    sync,
    suspend() {
      sleeping = true;
    },
    resume() {
      sleeping = false;
      return sync();
    },
  };
}

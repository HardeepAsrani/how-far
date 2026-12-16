/** The part of a child process the background runner needs. */
export interface BackgroundChild {
  on(event: 'exit' | 'error', listener: () => void): unknown;
  kill(): unknown;
}

/** Longest a background `how-far sync` may run before it is stopped. */
export const BACKGROUND_TIMEOUT_MS = 60_000;

/**
 * Runs short background jobs (the Codex status line's `how-far sync`) so that each one is
 * bounded in time and all of them can be stopped when the provider shuts down.
 */
export function backgroundRunner(spawn: (args: readonly string[]) => BackgroundChild, timeoutMs = BACKGROUND_TIMEOUT_MS) {
  const running = new Set<BackgroundChild>();
  return {
    run(args: readonly string[], done: () => void): void {
      let child: BackgroundChild;
      try {
        child = spawn(args);
      } catch {
        done();
        return;
      }
      let finished = false;
      const timer = setTimeout(() => child.kill(), timeoutMs);
      timer.unref?.();
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        running.delete(child);
        done();
      };
      running.add(child);
      child.on('exit', finish);
      child.on('error', finish);
    },
    /** Stops every job still running. */
    stopAll(): void {
      for (const child of running) child.kill();
      running.clear();
    },
    get size(): number {
      return running.size;
    },
  };
}

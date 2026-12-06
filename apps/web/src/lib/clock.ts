/** Source of time. Injected so tests and animation code never read the wall clock directly. */
export interface Clock {
  /** Milliseconds, monotonic within a session. */
  now(): number;
}

export const systemClock: Clock = {
  now: () => performance.now(),
};

/** Wall-clock timestamps for persisted records (e.g. history entries). */
export const wallClock: Clock = {
  now: () => Date.now(),
};

export interface FakeClock extends Clock {
  advance(ms: number): void;
  set(ms: number): void;
}

export function createFakeClock(start = 0): FakeClock {
  let t = start;
  return {
    now: () => t,
    advance: (ms) => {
      t += ms;
    },
    set: (ms) => {
      t = ms;
    },
  };
}

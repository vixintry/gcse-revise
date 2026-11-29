/**
 * A clock that can be corrected towards the cloud's time. Sync decides conflicts by "who changed it last",
 * so a phone whose clock is 10 minutes fast would otherwise win every conflict. Sync measures the difference
 * against the server and every timestamp the app writes goes through here.
 */
export interface Clock { now(): number; offset(): number; setOffset(ms: number): void }

export function createClock(base: () => number = () => Date.now()): Clock {
  let off = 0;
  return {
    now: () => base() + off,
    offset: () => off,
    setOffset: (ms) => { off = Number.isFinite(ms) ? Math.round(ms) : 0; },
  };
}

export const systemClock: Clock = createClock();

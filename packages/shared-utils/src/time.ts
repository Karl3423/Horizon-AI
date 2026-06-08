export const seconds = (n: number): number => n * 1_000;
export const minutes = (n: number): number => n * 60_000;
export const hours = (n: number): number => n * 3_600_000;
export const days = (n: number): number => n * 86_400_000;

export const now = (): Date => new Date();
export const nowMs = (): number => Date.now();
export const nowUnix = (): number => Math.floor(Date.now() / 1000);

export const isoNow = (): string => new Date().toISOString();

export interface Clock {
  now(): Date;
  nowMs(): number;
}

export const systemClock: Clock = {
  now: () => new Date(),
  nowMs: () => Date.now(),
};

export function fixedClock(date: Date | number): Clock {
  const ms = typeof date === 'number' ? date : date.getTime();
  return { now: () => new Date(ms), nowMs: () => ms };
}

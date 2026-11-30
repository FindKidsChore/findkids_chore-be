const DAY_MS = 86_400_000;
export const RESTORE_LIMIT = 3;
export const LOST_AFTER_MS = 3 * DAY_MS;
const DEFAULT_ZONE = 'Asia/Ho_Chi_Minh';

export type PetState = 'LOCKED' | 'ACTIVE' | 'FROZEN' | 'LOST';

export interface PetProgress {
  bestStreak: number;
  lastActivityAt: Date | null;
  lostAt: Date | null;
  restoreMonth: string | null;
  restoresUsed: number;
}

export function familyTimeZone(settings: unknown): string {
  const zone = (settings as { timeZone?: unknown } | null)?.timeZone;
  if (typeof zone === 'string') {
    try {
      return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions()
        .timeZone;
    } catch {
      return DEFAULT_ZONE;
    }
  }
  return DEFAULT_ZONE;
}

export function calendarDay(time: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(time);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function streakLengths(days: string[], today: string) {
  const todayNumber = Date.parse(today) / DAY_MS;
  let previous = -Infinity;
  let run = 0;
  let best = 0;
  for (const day of days) {
    const number = Date.parse(day) / DAY_MS;
    if (number === previous) continue;
    if (number > todayNumber) break;
    run = number === previous + 1 ? run + 1 : 1;
    previous = number;
    best = Math.max(best, run);
  }
  return { current: previous >= todayNumber - 1 ? run : 0, best };
}

function phaseFor(best: number) {
  if (best >= 101) return 3;
  if (best >= 30) return 2;
  return best >= 3 ? 1 : 0;
}

export function petState(progress: PetProgress | null, now: Date): PetState {
  if (!progress || progress.bestStreak < 3) return 'LOCKED';
  const elapsed = now.getTime() - (progress.lastActivityAt?.getTime() ?? 0);
  if (progress.lostAt || elapsed >= LOST_AFTER_MS) return 'LOST';
  return elapsed >= DAY_MS ? 'FROZEN' : 'ACTIVE';
}

function nextCalendarDay(now: Date, today: string, zone: string) {
  let low = now.getTime();
  let high = low + 36 * 60 * 60 * 1000;
  while (high - low > 1000) {
    const mid = Math.floor((low + high) / 2);
    if (calendarDay(new Date(mid), zone) === today) low = mid;
    else high = mid;
  }
  return high;
}

export function describePet(
  progress: PetProgress | null,
  days: string[],
  now: Date,
  zone: string,
) {
  const today = calendarDay(now, zone);
  const month = today.slice(0, 7);
  const streak = streakLengths(days, today);
  const bestStreak = Math.max(progress?.bestStreak ?? 0, streak.best);
  const state = petState(progress, now);
  const used = progress?.restoreMonth === month ? progress.restoresUsed : 0;
  const activity = progress?.lastActivityAt?.getTime();
  const nextDay = nextCalendarDay(now, today, zone);
  const nextTransition =
    activity !== undefined && (state === 'ACTIVE' || state === 'FROZEN')
      ? activity + (state === 'ACTIVE' ? DAY_MS : LOST_AFTER_MS)
      : nextDay;
  return {
    state,
    currentStreak: streak.current,
    bestStreak,
    phase: phaseFor(bestStreak),
    restoresRemaining: RESTORE_LIMIT - used,
    nextTransitionAt: new Date(Math.min(nextDay, nextTransition)),
    serverTime: now,
  };
}

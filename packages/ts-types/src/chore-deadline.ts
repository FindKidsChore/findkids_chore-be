/** All deadline calculations use Vietnam time, independently of the process TZ. */
const OFFSET = 7 * 3600000;
export const CHORE_REMINDER_GAP = 10 * 60000;
export function normalizeChoreStartTime(
  timeOfDay: string,
  time?: string | null,
) {
  if (!time) return time;
  const range = {
    MORNING: ["08:00", "12:00"],
    AFTERNOON: ["12:00", "18:00"],
    EVENING: ["18:00", "21:00"],
  }[timeOfDay];
  if (range && (time < range[0] || time >= range[1])) return range[0];
  const latest =
    { MORNING: "11:30", AFTERNOON: "17:30", EVENING: "20:30" }[timeOfDay] ??
    "23:29";
  return time > latest ? latest : time;
}
export function clampChoreDeadlineTime(
  timeOfDay: string,
  time?: string | null,
  startTime?: string | null,
) {
  if (!time) return time;
  startTime = normalizeChoreStartTime(timeOfDay, startTime);
  if (startTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) {
    const [hour, minute] = startTime.split(":").map(Number);
    const endMinutes = hour * 60 + minute + 30;
    const minimum = `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
    if (time < minimum) time = minimum;
  }
  const limit =
    { MORNING: "12:00", AFTERNOON: "18:00", EVENING: "21:00" }[timeOfDay] ??
    "23:59";
  return time > limit ? limit : time;
}
export function clampChoreDueDate(
  timeOfDay: string,
  date: Date,
  startTime?: string | null,
) {
  const limit = deadlineOnDay(date, timeOfDay);
  const localTime = new Date(date.getTime() + OFFSET)
    .toISOString()
    .slice(11, 16);
  const adjusted = clampChoreDeadlineTime(timeOfDay, localTime, startTime);
  if (adjusted !== localTime) return deadlineOnDay(date, timeOfDay, adjusted);
  return date > limit ? limit : date;
}
export function vietnamParts(at: Date) {
  const local = new Date(at.getTime() + OFFSET);
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth(),
    day: local.getUTCDate(),
    hour: local.getUTCHours(),
  };
}
export function deadlineOnDay(
  day: Date,
  timeOfDay: string,
  deadlineTime?: string | null,
): Date {
  const p = vietnamParts(day);
  const time =
    clampChoreDeadlineTime(timeOfDay, deadlineTime) ??
    { MORNING: "12:00", AFTERNOON: "18:00", EVENING: "21:00" }[timeOfDay] ??
    "23:59";
  const [hour, minute] = time.split(":").map(Number);
  const end = !deadlineTime && timeOfDay === "ANYTIME";
  return new Date(
    Date.UTC(
      p.year,
      p.month,
      p.day,
      hour,
      minute,
      end ? 59 : 0,
      end ? 999 : 0,
    ) - OFFSET,
  );
}
export function nextAwake(at: Date): Date {
  const p = vietnamParts(at);
  if (p.hour >= 8 && p.hour < 21) return at;
  return new Date(
    Date.UTC(p.year, p.month, p.day + (p.hour >= 21 ? 1 : 0), 8) - OFFSET,
  );
}
export function reminderSchedule(
  due: Date,
  timeOfDay: string,
  now: Date,
  redo = false,
) {
  const p = vietnamParts(due);
  const evening =
    !redo &&
    (timeOfDay === "EVENING" ||
      timeOfDay === "ANYTIME" ||
      p.hour >= 21 ||
      p.hour < 8);
  const start = evening
    ? timeOfDay === "ANYTIME" && p.hour === 23
      ? deadlineOnDay(due, "EVENING", "20:30")
      : new Date(due.getTime() - 3 * CHORE_REMINDER_GAP)
    : due;
  // Missed windows are spread out from now; never replay three reminders at once.
  const nextReminderAt = nextAwake(
    new Date(Math.max(start.getTime(), now.getTime())),
  );
  const penaltyEligibleAt = new Date(
    Math.max(
      due.getTime() + (evening ? 0 : 3 * CHORE_REMINDER_GAP),
      nextReminderAt.getTime() + 3 * CHORE_REMINDER_GAP,
    ),
  );
  return { nextReminderAt, penaltyEligibleAt };
}
export function resetChoreReminders(
  due: Date,
  timeOfDay: string,
  enabled: boolean,
  now = new Date(),
  redo = false,
) {
  return {
    reminderCount: 0,
    lastReminderAt: null,
    notificationBlockedAt: null,
    ...(enabled
      ? reminderSchedule(due, timeOfDay, now, redo)
      : { nextReminderAt: null, penaltyEligibleAt: null }),
  };
}
export function validRetryDeadline(due: Date, now = new Date()) {
  return (
    Number.isFinite(due.getTime()) &&
    due.getTime() >= now.getTime() + 30 * 60000 &&
    nextAwake(due).getTime() === due.getTime()
  );
}

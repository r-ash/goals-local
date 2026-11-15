/** Pure formatting helpers for the History blade. */

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "just now", "3 min ago", "today 14:05", "yesterday 14:05", "12 Nov 14:05". */
export function relativeTime(time: number, now: number): string {
  const d = new Date(time);
  const diff = now - time;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`;
  const days = Math.round((startOfDay(new Date(now)) - startOfDay(d)) / 86_400_000);
  if (days === 0) return `today ${hhmm(d)}`;
  if (days === 1) return `yesterday ${hhmm(d)}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${
    d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`
  } ${hhmm(d)}`;
}

/** The exact local date and time, for a tooltip. */
export function exactTime(time: number): string {
  const d = new Date(time);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hhmm(d)}:${pad(d.getSeconds())}`;
}

/** A day heading: "Today", "Yesterday" or "12 Nov 2026". */
export function dayHeading(time: number, now: number): string {
  const d = new Date(time);
  const days = Math.round((startOfDay(new Date(now)) - startOfDay(d)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export const dayKey = (time: number): string => {
  const d = new Date(time);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

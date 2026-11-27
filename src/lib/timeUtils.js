const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const toDate = (value) => (value instanceof Date ? value : new Date(value));
const isValid = (value) => !Number.isNaN(toDate(value).getTime());

const timeFormatter = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const monthDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const monthDayYear = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
const fullStamp = new Intl.DateTimeFormat(undefined, {
  weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
});

export function startOfDay(value) {
  const d = toDate(value);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function isSameDay(a, b) {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}

function daysAgo(value, now = new Date()) {
  return Math.round((startOfDay(now) - startOfDay(value)) / DAY);
}

/** Compact feed time like X: "now", "42s", "5m", "2h", "4d", then "Mar 3" / "Mar 3, 2024". */
export function relativeTime(value, now = new Date()) {
  if (!isValid(value)) return '';
  const date = toDate(value);
  const diff = now - date;
  if (Number.isNaN(diff)) return '';
  if (diff < 10 * 1000) return 'now';
  if (diff < MINUTE) return `${Math.floor(diff / 1000)}s`;
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}d`;
  return date.getFullYear() === now.getFullYear() ? monthDay.format(date) : monthDayYear.format(date);
}

/** "11:42 PM" */
export function formatClock(value) {
  if (!isValid(value)) return '';
  return timeFormatter.format(toDate(value));
}

/** Label for a chat date divider: "Today", "Yesterday", "Monday", "Mar 3, 2025". */
export function chatDividerLabel(value, now = new Date()) {
  if (!isValid(value)) return '';
  const date = toDate(value);
  const ago = daysAgo(date, now);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  if (ago > 1 && ago < 7) return weekday.format(date);
  return date.getFullYear() === now.getFullYear() ? monthDay.format(date) : monthDayYear.format(date);
}

/** Message timestamp with day context: "Today 9:01 AM", "Yesterday 11:42 PM", "Mar 3 4:15 PM". */
export function chatTimestamp(value, now = new Date()) {
  if (!isValid(value)) return '';
  const date = toDate(value);
  const ago = daysAgo(date, now);
  const clock = formatClock(date);
  if (ago === 0) return `Today ${clock}`;
  if (ago === 1) return `Yesterday ${clock}`;
  if (ago > 1 && ago < 7) return `${weekday.format(date)} ${clock}`;
  const day = date.getFullYear() === now.getFullYear() ? monthDay.format(date) : monthDayYear.format(date);
  return `${day} ${clock}`;
}

/** Full timestamp for tooltips. */
export function fullTimestamp(value) {
  if (!isValid(value)) return '';
  return fullStamp.format(toDate(value));
}

/** True when two consecutive chat messages should render as one visual group. */
export function shouldGroupMessages(previous, current, windowMs = 5 * MINUTE) {
  if (!previous || !current) return false;
  if (previous.author_id !== current.author_id) return false;
  if (current.reply_to_id) return false;
  const a = toDate(previous.created_at);
  const b = toDate(current.created_at);
  return isSameDay(a, b) && b - a < windowMs;
}

/** True when a date divider belongs between two consecutive messages. */
export function needsDateDivider(previous, current) {
  if (!current) return false;
  if (!previous) return true;
  return !isSameDay(previous.created_at, current.created_at);
}

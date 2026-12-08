// All times are shown in the browser's local time zone; `timeZoneLabel` names it for the UI.

const dateTimeFmt = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

const fullDateTimeFmt = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

function toDate(value: string | number | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

/**
 * "8 Dec, 14:05" (en-GB) / "Dec 8, 2:05 PM" (en-US). Has the date because departures can be two
 * weeks out and trips run over days; no weekday, so it fits the checkpoint table's ETA column.
 */
export function formatDayTime(value: string | number | Date): string {
  return dateTimeFmt.format(toDate(value));
}

/** "Mon, 7 Dec, 14:05" */
export function formatDateTime(value: string | number | Date): string {
  return fullDateTimeFmt.format(toDate(value));
}

/** "14:05" */
export function formatTime(value: string | number | Date): string {
  return timeFmt.format(toDate(value));
}

/** The short name of the browser's time zone, e.g. "MST" or "GMT+5". */
export function timeZoneLabel(at: Date = new Date()): string {
  const part = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
    .formatToParts(at)
    .find((p) => p.type === 'timeZoneName');
  return part?.value ?? 'local time';
}

/** 9.48 -> "9 h 29 min"; under an hour -> "45 min". */
export function formatHours(hours: number): string {
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function formatMinutes(minutes: number): string {
  return formatHours(minutes / 60);
}

/** Whole miles, or up to one decimal under 10 mi, so a short trip's 0.5 mi doesn't read "1 mi" in one place. */
export function formatMileage(miles: number): string {
  return miles.toLocaleString(undefined, { maximumFractionDigits: miles < 10 ? 1 : 0 });
}

export function formatMiles(miles: number): string {
  return `${formatMileage(miles)} mi`;
}

/** In/hr to two decimals, so light rain and snow show: 0 -> "0.00", 0.034 -> "0.03", 0.004 -> "<0.01". */
export function formatInches(value: number): string {
  return value > 0 && value < 0.01 ? '<0.01' : value.toFixed(2);
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** A local Date as the value of an `<input type="datetime-local">` ("2026-12-07T14:05"). */
export function toDateTimeLocalValue(date: Date): string {
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/**
 * A `datetime-local` value (browser local time) as ISO 8601 with the browser's UTC offset,
 * e.g. "2026-12-07T14:05:00-07:00". Returns null for an empty or invalid value.
 */
export function dateTimeLocalToIso(value: string): string | null {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return null;
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  return `${toDateTimeLocalValue(date)}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

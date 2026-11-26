const DAY = 86_400_000;
const pad = (n) => String(n).padStart(2, '0');

export function clampOffset(tz) {
  const n = Number(tz);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-840, Math.min(840, Math.trunc(n)));
}

/** A Date whose UTC fields read as the client's local wall clock. */
export function localNow(tz = 0) {
  return new Date(Date.now() + clampOffset(tz) * 60_000);
}

export function localDateString(date) {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function parseLocalDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return null;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date;
}

export function addDays(date, days) {
  return new Date(date.getTime() + days * DAY);
}

export function addMonths(date, months) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, date.getUTCDate()));
}

export function startOfWeek(date) {
  const day = date.getUTCDay(); // 0 = Sunday
  const diff = (day + 6) % 7; // Monday = 0
  return addDays(date, -diff);
}

export function endOfMonth(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
}

/** Convert a local wall-clock date to the UTC ISO instant used by the database. */
export function localDateToUtcIso(dateString, tz = 0) {
  const date = parseLocalDate(dateString);
  if (!date) return null;
  return new Date(date.getTime() - clampOffset(tz) * 60_000).toISOString();
}

export function localDateLabel(dateString, opts = {}) {
  const date = parseLocalDate(dateString);
  if (!date) return dateString;
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(opts.withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

export function monthKey(date) {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

export function monthLabel(key, withYear = false) {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', {
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

const PERIOD_LABELS = {
  week: 'This week',
  month: 'This month',
  year: 'This year',
  custom: 'Custom range',
};

/**
 * Build a calendar-aligned period plus its previous comparison window,
 * converted into UTC query bounds.
 */
export function buildRange({ period = 'month', from, to, tz = 0 } = {}) {
  const offset = clampOffset(tz);
  const now = localNow(offset);
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  let start;
  let end;
  let label = PERIOD_LABELS[period] || PERIOD_LABELS.month;
  let prevStart;
  let prevEnd;

  if (period === 'week') {
    start = startOfWeek(today);
    end = addDays(start, 7);
    prevStart = addDays(start, -7);
    prevEnd = start;
    const endInclusive = addDays(end, -1);
    label = `${localDateLabel(localDateString(start))} – ${localDateLabel(localDateString(endInclusive), { withYear: true })}`;
  } else if (period === 'year') {
    start = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
    end = new Date(Date.UTC(today.getUTCFullYear() + 1, 0, 1));
    prevStart = new Date(Date.UTC(today.getUTCFullYear() - 1, 0, 1));
    prevEnd = start;
    label = String(today.getUTCFullYear());
  } else if (period === 'custom') {
    const fromDate = parseLocalDate(from);
    const toDate = parseLocalDate(to);
    if (!fromDate || !toDate) {
      const error = new Error('A valid custom start and end date are required');
      error.status = 400;
      error.code = 'VALIDATION';
      throw error;
    }
    if (fromDate > toDate) {
      const error = new Error('The start date must be before the end date');
      error.status = 400;
      error.code = 'VALIDATION';
      throw error;
    }
    start = fromDate;
    end = addDays(toDate, 1);
    const span = Math.round((end - start) / DAY);
    prevEnd = start;
    prevStart = addDays(start, -span);
    label = `${localDateLabel(from)} – ${localDateLabel(to, { withYear: true })}`;
  } else {
    start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    end = endOfMonth(start);
    prevStart = endOfMonth(addMonths(start, -1));
    prevStart = new Date(Date.UTC(prevStart.getUTCFullYear(), prevStart.getUTCMonth() - 1, 1));
    prevEnd = start;
    label = start.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  const startDate = localDateString(start);
  const endDate = localDateString(end); // exclusive
  const spanDays = Math.round((end - start) / DAY);

  // Compare calendar periods like-for-like: month-to-date vs the same days of the
  // previous month, YTD vs the same days of last year. Without this, an eight-day
  // November would be compared with a full 31-day October and every delta would
  // look catastrophically negative.
  if (period === 'week' || period === 'month' || period === 'year') {
    const elapsedDays = Math.max(1, Math.min(spanDays, Math.round((addDays(today, 1) - start) / DAY)));
    const matchedEnd = addDays(prevStart, elapsedDays);
    if (matchedEnd < prevEnd) prevEnd = matchedEnd;
  }

  const granularity =
    period === 'year' ? 'month' : period === 'week' ? 'day' : spanDays <= 35 ? 'day' : spanDays <= 120 ? 'week' : 'month';

  const buckets = [];
  if (granularity === 'day') {
    for (let i = 0; i < spanDays; i += 1) {
      const d = addDays(start, i);
      const key = localDateString(d);
      buckets.push({
        key,
        label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
        fullLabel: localDateLabel(key, { withYear: true }),
        start: key,
        end: localDateString(addDays(d, 1)),
      });
    }
  } else if (granularity === 'week') {
    for (let cursor = start; cursor < end; cursor = addDays(cursor, 7)) {
      const bucketEnd = addDays(cursor, 7) < end ? addDays(cursor, 7) : end;
      const key = localDateString(cursor);
      buckets.push({
        key,
        label: localDateLabel(key),
        fullLabel: `${localDateLabel(key)} – ${localDateLabel(localDateString(addDays(bucketEnd, -1)), { withYear: true })}`,
        start: key,
        end: localDateString(bucketEnd),
      });
    }
  } else {
    let cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
    while (cursor < end) {
      const next = addMonths(cursor, 1);
      const key = monthKey(cursor);
      buckets.push({
        key,
        label: monthLabel(key, start.getUTCFullYear() !== end.getUTCFullYear()),
        fullLabel: cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
        start: localDateString(cursor),
        end: localDateString(next),
      });
      cursor = next;
    }
  }

  return {
    period,
    tz: offset,
    label,
    start: startDate,
    end: endDate, // exclusive local date
    startIso: localDateToUtcIso(startDate, offset),
    endIso: localDateToUtcIso(endDate, offset),
    previous: {
      start: localDateString(prevStart),
      end: localDateString(prevEnd),
      startIso: localDateToUtcIso(localDateString(prevStart), offset),
      endIso: localDateToUtcIso(localDateString(prevEnd), offset),
    },
    spanDays,
    granularity,
    buckets,
    // For expense_date (plain local dates), inclusive last day:
    endDateInclusive: localDateString(addDays(end, -1)),
  };
}

/** Range ending today (used by AI questions like "last 7 days"). */
export function trailingRange(days, tz = 0) {
  const offset = clampOffset(tz);
  const now = localNow(offset);
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = addDays(today, -(days - 1));
  const end = addDays(today, 1);
  const startDate = localDateString(start);
  const endDate = localDateString(end);
  return {
    period: 'custom',
    tz: offset,
    label: `Last ${days} days`,
    start: startDate,
    end: endDate,
    startIso: localDateToUtcIso(startDate, offset),
    endIso: localDateToUtcIso(endDate, offset),
    previous: {
      start: localDateString(addDays(start, -days)),
      end: startDate,
      startIso: localDateToUtcIso(localDateString(addDays(start, -days)), offset),
      endIso: localDateToUtcIso(startDate, offset),
    },
    spanDays: days,
    granularity: days <= 35 ? 'day' : days <= 120 ? 'week' : 'month',
    buckets: Array.from({ length: days }, (_, i) => {
      const d = addDays(start, i);
      const key = localDateString(d);
      return {
        key,
        label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
        fullLabel: localDateLabel(key, { withYear: true }),
        start: key,
        end: localDateString(addDays(d, 1)),
      };
    }),
    endDateInclusive: localDateString(addDays(end, -1)),
  };
}

export const DAY_MS = DAY;

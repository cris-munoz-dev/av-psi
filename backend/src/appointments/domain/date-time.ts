export const CLINIC_TIMEZONE = 'America/Santiago';

export interface DateOnlyParts {
  year: number;
  month: number;
  day: number;
}

export interface ZonedDateTimeParts extends DateOnlyParts {
  hour: number;
  minute: number;
  second: number;
}

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export function getZonedParts(
  date: Date,
  timeZone: string = CLINIC_TIMEZONE,
): ZonedDateTimeParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const values: Record<string, number> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      values[part.type] = Number(part.value);
    }
  }

  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
  };
}

export function formatDateOnly(parts: DateOnlyParts): string {
  const year = parts.year.toString().padStart(4, '0');
  const month = parts.month.toString().padStart(2, '0');
  const day = parts.day.toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateOnly(dateStr: string): DateOnlyParts {
  const match = DATE_ONLY_REGEX.exec(dateStr);
  if (!match) {
    throw new RangeError(
      `Invalid date format, expected YYYY-MM-DD: ${dateStr}`,
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));

  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date: ${dateStr}`);
  }

  return { year, month, day };
}

export function formatDateOnlyInZone(
  date: Date,
  timeZone: string = CLINIC_TIMEZONE,
): string {
  return formatDateOnly(getZonedParts(date, timeZone));
}

/**
 * Converts a YYYY-MM-DD date into the UTC midnight Date used by PostgreSQL
 * DATE columns through Prisma.
 */
export function parseDateOnlyToUtc(dateStr: string): Date {
  const { year, month, day } = parseDateOnly(dateStr);
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatUtcDateOnly(date: Date): string {
  return formatDateOnly({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  });
}

export function getIsoWeekday(dateStr: string): number {
  const { year, month, day } = parseDateOnly(dateStr);
  const jsDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

export function addDaysToDateOnly(dateStr: string, days: number): string {
  const { year, month, day } = parseDateOnly(dateStr);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return formatDateOnly({
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  });
}

export function countDaysInclusive(fromStr: string, toStr: string): number {
  const from = parseDateOnly(fromStr);
  const to = parseDateOnly(toStr);
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);
  return Math.floor((toUtc - fromUtc) / (24 * 60 * 60 * 1000)) + 1;
}

function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const parts = getZonedParts(date, timeZone);
  const localAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  const truncatedInstant = Math.floor(date.getTime() / 1000) * 1000;
  return localAsUtc - truncatedInstant;
}

/**
 * Converts a local wall-clock date/time in the given time zone into a UTC Date.
 * Handles DST offsets by resolving the zone offset around the target instant.
 */
export function zonedDateTimeToUtc(
  dateStr: string,
  hour: number,
  minute = 0,
  timeZone: string = CLINIC_TIMEZONE,
): Date {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new RangeError(`Invalid hour: ${hour}`);
  }
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
    throw new RangeError(`Invalid minute: ${minute}`);
  }

  const { year, month, day } = parseDateOnly(dateStr);
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const firstOffset = getTimeZoneOffsetMs(new Date(utcGuess), timeZone);
  let candidate = utcGuess - firstOffset;
  const secondOffset = getTimeZoneOffsetMs(new Date(candidate), timeZone);
  if (secondOffset !== firstOffset) {
    candidate = utcGuess - secondOffset;
  }

  const resolved = new Date(candidate);
  const resolvedParts = getZonedParts(resolved, timeZone);
  if (
    resolvedParts.year !== year ||
    resolvedParts.month !== month ||
    resolvedParts.day !== day ||
    resolvedParts.hour !== hour ||
    resolvedParts.minute !== minute
  ) {
    throw new RangeError(
      `The local time ${dateStr} ${hour.toString().padStart(2, '0')}:${minute
        .toString()
        .padStart(2, '0')} does not exist in ${timeZone}`,
    );
  }

  return resolved;
}

export function startOfLocalDayUtc(
  dateStr: string,
  timeZone: string = CLINIC_TIMEZONE,
): Date {
  return zonedDateTimeToUtc(dateStr, 0, 0, timeZone);
}

export function endOfLocalDayUtc(
  dateStr: string,
  timeZone: string = CLINIC_TIMEZONE,
): Date {
  const nextDay = addDaysToDateOnly(dateStr, 1);
  return new Date(startOfLocalDayUtc(nextDay, timeZone).getTime() - 1);
}

export function getLocalDateAndHour(
  date: Date,
  timeZone: string = CLINIC_TIMEZONE,
): { dateStr: string; hour: number; minute: number; second: number } {
  const parts = getZonedParts(date, timeZone);
  return {
    dateStr: formatDateOnly(parts),
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

export function formatLocalDateTimeWithOffset(
  date: Date,
  timeZone: string = CLINIC_TIMEZONE,
): string {
  const parts = getZonedParts(date, timeZone);
  const offsetMs = getTimeZoneOffsetMs(date, timeZone);
  const offsetMinutes = Math.round(offsetMs / 60000);
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absoluteMinutes = Math.abs(offsetMinutes);
  const offsetHours = Math.floor(absoluteMinutes / 60)
    .toString()
    .padStart(2, '0');
  const remainingMinutes = (absoluteMinutes % 60).toString().padStart(2, '0');
  const localDate = formatDateOnly(parts);
  const localTime = `${parts.hour.toString().padStart(2, '0')}:${parts.minute
    .toString()
    .padStart(2, '0')}:${parts.second.toString().padStart(2, '0')}`;

  return `${localDate}T${localTime}${sign}${offsetHours}:${remainingMinutes}`;
}

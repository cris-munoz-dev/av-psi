const CLINIC_TIMEZONE = 'America/Santiago';

function getTimeZoneOffsetMs(instant: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - instant.getTime();
}

/**
 * Converts a local date (YYYY-MM-DD) and hour/minute in America/Santiago
 * into an ISO instant in UTC.
 */
export function chileDateTimeToIso(
  dateStr: string,
  hour: number,
  minute = 0,
): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const wallClockUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  const firstOffset = getTimeZoneOffsetMs(
    new Date(wallClockUtc),
    CLINIC_TIMEZONE,
  );
  let instant = wallClockUtc - firstOffset;
  const secondOffset = getTimeZoneOffsetMs(
    new Date(instant),
    CLINIC_TIMEZONE,
  );
  instant = wallClockUtc - secondOffset;
  return new Date(instant).toISOString();
}

export function formatIsoInChile(iso: string): {
  date: string;
  time: string;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date(iso))) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

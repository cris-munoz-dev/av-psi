export interface MonthCursor {
  year: number;
  monthIndex: number;
}

export interface MonthBounds {
  from: string;
  to: string;
}

export interface CalendarCell {
  date: string;
  dayNumber: number;
}

function pad(value: number): string {
  return value.toString().padStart(2, '0');
}

export function formatDateOnly(
  year: number,
  month: number,
  day: number,
): string {
  return `${year.toString().padStart(4, '0')}-${pad(month)}-${pad(day)}`;
}

export function parseDateOnly(dateStr: string): {
  year: number;
  month: number;
  day: number;
} {
  const [year, month, day] = dateStr.split('-').map(Number);
  return { year, month, day };
}

export function getCurrentTimestampMs(): number {
  return Date.now();
}

export function getTodayInChile(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const values: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date())) {
    if (part.type !== 'literal') {
      values[part.type] = part.value;
    }
  }
  return `${values.year}-${values.month}-${values.day}`;
}

export function getCurrentMonthInChile(): MonthCursor {
  const today = parseDateOnly(getTodayInChile());
  return { year: today.year, monthIndex: today.month - 1 };
}

export function monthBounds(cursor: MonthCursor): MonthBounds {
  const lastDay = new Date(cursor.year, cursor.monthIndex + 1, 0).getDate();
  return {
    from: formatDateOnly(cursor.year, cursor.monthIndex + 1, 1),
    to: formatDateOnly(cursor.year, cursor.monthIndex + 1, lastDay),
  };
}

export function buildMonthGrid(cursor: MonthCursor): Array<CalendarCell | null> {
  const firstJsDay = new Date(cursor.year, cursor.monthIndex, 1).getDay();
  const leadingEmpty = (firstJsDay + 6) % 7;
  const daysInMonth = new Date(
    cursor.year,
    cursor.monthIndex + 1,
    0,
  ).getDate();

  const cells: Array<CalendarCell | null> = [];
  for (let index = 0; index < leadingEmpty; index += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      date: formatDateOnly(cursor.year, cursor.monthIndex + 1, day),
      dayNumber: day,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

export function shiftMonth(
  cursor: MonthCursor,
  delta: number,
): MonthCursor {
  const shifted = new Date(cursor.year, cursor.monthIndex + delta, 1);
  return { year: shifted.getFullYear(), monthIndex: shifted.getMonth() };
}

export function formatMonthTitle(cursor: MonthCursor): string {
  return new Intl.DateTimeFormat('es-CL', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(cursor.year, cursor.monthIndex, 1)));
}

export function formatLongDate(dateStr: string): string {
  const { year, month, day } = parseDateOnly(dateStr);
  return new Intl.DateTimeFormat('es-CL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function isSameMonth(
  cursor: MonthCursor,
  today: string,
): boolean {
  const parsed = parseDateOnly(today);
  return (
    cursor.year === parsed.year && cursor.monthIndex === parsed.month - 1
  );
}

export const HOLIDAY_TYPES = [
  'NATIONAL',
  'REGIONAL',
  'CLINIC_CLOSURE',
] as const;

export type HolidayType = (typeof HOLIDAY_TYPES)[number];

export const HOLIDAY_SOURCES = ['CALCULATED', 'SYNCED', 'MANUAL'] as const;

export type HolidaySource = (typeof HOLIDAY_SOURCES)[number];

export interface HolidayEntry {
  id: string | null;
  date: string;
  name: string;
  type: HolidayType;
  source: HolidaySource;
  active: boolean;
}

export interface HolidayCalendar {
  getHolidaysBetween(
    from: string,
    to: string,
    trx_trace_id: string | null,
  ): Promise<Map<string, HolidayEntry>>;
}

export function isHolidayType(value: unknown): value is HolidayType {
  return (
    typeof value === 'string' &&
    (HOLIDAY_TYPES as readonly string[]).includes(value)
  );
}

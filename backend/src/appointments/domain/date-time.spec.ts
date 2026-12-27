import {
  addDaysToDateOnly,
  countDaysInclusive,
  formatDateOnlyInZone,
  formatLocalDateTimeWithOffset,
  getIsoWeekday,
  getLocalDateAndHour,
  parseDateOnly,
  zonedDateTimeToUtc,
} from './date-time';

describe('date-time domain helpers', () => {
  it('parses valid date-only values and rejects invalid ones', () => {
    expect(parseDateOnly('2026-12-28')).toEqual({
      year: 2026,
      month: 12,
      day: 28,
    });
    expect(() => parseDateOnly('2026-02-30')).toThrow(RangeError);
    expect(() => parseDateOnly('28-12-2026')).toThrow(RangeError);
  });

  it('calculates ISO weekdays and date arithmetic', () => {
    expect(getIsoWeekday('2026-12-27')).toBe(7);
    expect(getIsoWeekday('2026-12-28')).toBe(1);
    expect(addDaysToDateOnly('2026-12-31', 1)).toBe('2027-01-01');
    expect(countDaysInclusive('2026-12-28', '2026-12-30')).toBe(3);
  });

  it('converts Santiago local times using the correct DST offset', () => {
    expect(zonedDateTimeToUtc('2026-01-15', 10).toISOString()).toBe(
      '2026-01-15T13:00:00.000Z',
    );
    expect(zonedDateTimeToUtc('2026-07-15', 10).toISOString()).toBe(
      '2026-07-15T14:00:00.000Z',
    );
  });

  it('handles the DST transition day in Chile', () => {
    expect(zonedDateTimeToUtc('2026-09-05', 10).toISOString()).toBe(
      '2026-09-05T14:00:00.000Z',
    );
    expect(zonedDateTimeToUtc('2026-09-06', 10).toISOString()).toBe(
      '2026-09-06T13:00:00.000Z',
    );
  });

  it('formats local date-time strings with offset', () => {
    const date = new Date('2026-01-15T13:00:00.000Z');
    expect(formatLocalDateTimeWithOffset(date)).toBe(
      '2026-01-15T10:00:00-03:00',
    );
    expect(formatDateOnlyInZone(date)).toBe('2026-01-15');
    expect(getLocalDateAndHour(date)).toEqual({
      dateStr: '2026-01-15',
      hour: 10,
      minute: 0,
      second: 0,
    });
  });
});

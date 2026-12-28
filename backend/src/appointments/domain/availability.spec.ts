import {
  SlotUnavailableError,
  AppointmentValidationError,
} from './appointment.errors';
import {
  buildDayAvailability,
  rangesOverlap,
  validateBookableSlot,
} from './availability';
import {
  getDefaultAvailabilityConfig,
  normalizeAvailabilityConfig,
} from './availability-config';
import { zonedDateTimeToUtc } from './date-time';

describe('availability slot generation', () => {
  it('offers hourly 45 minute slots from 10:00 to 18:00 on business days', () => {
    const config = getDefaultAvailabilityConfig();
    const now = new Date('2026-12-27T12:00:00.000Z');
    const day = buildDayAvailability('2026-12-28', config, [], now);

    expect(day.enabled).toBe(true);
    expect(day.slots).toHaveLength(9);
    expect(day.slots[0].localTime).toBe('10:00');
    expect(day.slots[0].start).toBe('2026-12-28T10:00:00-03:00');
    expect(day.slots[8].localTime).toBe('18:00');
    expect(day.slots[0].durationMinutes).toBe(45);
    expect(day.slots.every((slot) => slot.available)).toBe(true);
  });

  it('marks holidays as disabled with their name', () => {
    const config = getDefaultAvailabilityConfig();
    const now = new Date('2026-12-27T12:00:00.000Z');
    const holidays = new Map([
      [
        '2026-12-28',
        {
          id: null,
          date: '2026-12-28',
          name: 'Feriado de prueba',
          type: 'NATIONAL' as const,
          source: 'CALCULATED' as const,
          active: true,
        },
      ],
    ]);

    const day = buildDayAvailability('2026-12-28', config, [], now, holidays);

    expect(day.enabled).toBe(false);
    expect(day.reason).toBe('HOLIDAY');
    expect(day.holidayName).toBe('Feriado de prueba');
    expect(day.slots).toEqual([]);
  });

  it('marks non-business days and excluded dates as disabled', () => {
    const config = normalizeAvailabilityConfig({
      excludedDates: ['2026-12-29'],
    });
    const now = new Date('2026-12-27T12:00:00.000Z');

    const sunday = buildDayAvailability('2026-12-27', config, [], now);
    expect(sunday.enabled).toBe(false);
    expect(sunday.reason).toBe('NOT_BUSINESS_DAY');
    expect(sunday.slots).toEqual([]);

    const excluded = buildDayAvailability('2026-12-29', config, [], now);
    expect(excluded.enabled).toBe(false);
    expect(excluded.reason).toBe('EXCLUDED_DATE');
  });

  it('marks booked slots as occupied and slots under 24h as insufficient notice', () => {
    const config = getDefaultAvailabilityConfig();
    const bookedStart = zonedDateTimeToUtc('2026-12-28', 11);
    const bookedEnd = new Date(bookedStart.getTime() + 45 * 60 * 1000);
    const now = zonedDateTimeToUtc('2026-12-27', 10, 30);
    const day = buildDayAvailability(
      '2026-12-28',
      config,
      [{ start: bookedStart, end: bookedEnd }],
      now,
    );

    const slot10 = day.slots.find((slot) => slot.localTime === '10:00');
    const slot11 = day.slots.find((slot) => slot.localTime === '11:00');
    const slot12 = day.slots.find((slot) => slot.localTime === '12:00');

    expect(slot10?.status).toBe('INSUFFICIENT_NOTICE');
    expect(slot10?.available).toBe(false);
    expect(slot11?.status).toBe('OCCUPIED');
    expect(slot11?.available).toBe(false);
    expect(slot12?.status).toBe('AVAILABLE');
  });

  it('detects interval overlap using the 45 minute duration', () => {
    const firstStart = new Date('2026-12-28T13:00:00.000Z');
    const firstEnd = new Date('2026-12-28T13:45:00.000Z');
    const overlappingStart = new Date('2026-12-28T13:30:00.000Z');
    const overlappingEnd = new Date('2026-12-28T14:15:00.000Z');
    const laterStart = new Date('2026-12-28T14:00:00.000Z');
    const laterEnd = new Date('2026-12-28T14:45:00.000Z');

    expect(
      rangesOverlap(firstStart, firstEnd, overlappingStart, overlappingEnd),
    ).toBe(true);
    expect(rangesOverlap(firstStart, firstEnd, laterStart, laterEnd)).toBe(
      false,
    );
  });
});

describe('booking validation', () => {
  const config = normalizeAvailabilityConfig({
    blocks: [
      { hour: 10, modalities: ['ONLINE'] },
      { hour: 11, modalities: ['ONLINE', 'PRESENCIAL'] },
    ],
  });

  it('accepts a valid slot with at least 24 hours of notice', () => {
    const slotStart = zonedDateTimeToUtc('2026-12-28', 11);
    const now = new Date(slotStart.getTime() - 24 * 60 * 60 * 1000);

    const slot = validateBookableSlot({
      requestedDate: slotStart,
      modality: 'PRESENCIAL',
      config,
      bookedRanges: [],
      now,
    });
    expect(slot.localDate).toBe('2026-12-28');
    expect(slot.localTime).toBe('11:00');
    expect(slot.durationMinutes).toBe(45);
  });

  it('rejects bookings with less than 24 hours of notice', () => {
    const slotStart = zonedDateTimeToUtc('2026-12-28', 11);
    const now = new Date(slotStart.getTime() - 23 * 60 * 60 * 1000);

    expect(() =>
      validateBookableSlot({
        requestedDate: slotStart,
        modality: 'ONLINE',
        config,
        bookedRanges: [],
        now,
      }),
    ).toThrow(AppointmentValidationError);
  });

  it('rejects slots outside the configured schedule, non-hour starts and disabled modalities', () => {
    const slotStart = zonedDateTimeToUtc('2026-12-28', 11);
    const now = new Date('2026-12-20T12:00:00.000Z');

    expect(() =>
      validateBookableSlot({
        requestedDate: zonedDateTimeToUtc('2026-12-28', 12),
        modality: 'ONLINE',
        config,
        bookedRanges: [],
        now,
      }),
    ).toThrow(AppointmentValidationError);

    const notOnHour = new Date(slotStart.getTime() + 15 * 60 * 1000);
    expect(() =>
      validateBookableSlot({
        requestedDate: notOnHour,
        modality: 'ONLINE',
        config,
        bookedRanges: [],
        now,
      }),
    ).toThrow(AppointmentValidationError);

    expect(() =>
      validateBookableSlot({
        requestedDate: zonedDateTimeToUtc('2026-12-28', 10),
        modality: 'PRESENCIAL',
        config,
        bookedRanges: [],
        now,
      }),
    ).toThrow(AppointmentValidationError);
  });

  it('rejects a booking on a holiday', () => {
    const slotStart = zonedDateTimeToUtc('2026-12-28', 10);
    const now = new Date('2026-12-20T12:00:00.000Z');
    const holidays = new Map([
      [
        '2026-12-28',
        {
          id: null,
          date: '2026-12-28',
          name: 'Feriado de prueba',
          type: 'NATIONAL' as const,
          source: 'CALCULATED' as const,
          active: true,
        },
      ],
    ]);

    expect(() =>
      validateBookableSlot({
        requestedDate: slotStart,
        modality: 'ONLINE',
        config,
        bookedRanges: [],
        now,
        holidays,
      }),
    ).toThrow(/feriado Feriado de prueba/);
  });

  it('rejects an occupied slot with a slot unavailable error', () => {
    const slotStart = zonedDateTimeToUtc('2026-12-28', 11);
    const slotEnd = new Date(slotStart.getTime() + 45 * 60 * 1000);
    const now = new Date('2026-12-20T12:00:00.000Z');

    expect(() =>
      validateBookableSlot({
        requestedDate: slotStart,
        modality: 'ONLINE',
        config,
        bookedRanges: [{ start: slotStart, end: slotEnd }],
        now,
      }),
    ).toThrow(SlotUnavailableError);
  });
});

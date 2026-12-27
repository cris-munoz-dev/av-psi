import { AvailabilityConfigError } from './appointment.errors';
import {
  getDefaultAvailabilityConfig,
  normalizeAvailabilityConfig,
} from './availability-config';

describe('availability configuration', () => {
  it('uses business days 10:00-18:00 and 45 minute sessions by default', () => {
    const config = getDefaultAvailabilityConfig();
    expect(config.days).toEqual([1, 2, 3, 4, 5]);
    expect(config.blocks.map((block) => block.hour)).toEqual([
      10, 11, 12, 13, 14, 15, 16, 17, 18,
    ]);
    expect(config.sessionDurationMinutes).toBe(45);
    expect(config.excludedDates).toEqual([]);
    expect(normalizeAvailabilityConfig(null)).toEqual(config);
  });

  it('keeps compatibility with the legacy hours/days format', () => {
    const config = normalizeAvailabilityConfig({
      days: [1, 3, 5],
      hours: [10, 12, 18],
    });
    expect(config.days).toEqual([1, 3, 5]);
    expect(config.blocks).toEqual([
      { hour: 10, modalities: ['ONLINE', 'PRESENCIAL'] },
      { hour: 12, modalities: ['ONLINE', 'PRESENCIAL'] },
      { hour: 18, modalities: ['ONLINE', 'PRESENCIAL'] },
    ]);
  });

  it('supports blocks with explicit modalities and excluded dates', () => {
    const config = normalizeAvailabilityConfig({
      blocks: [
        { hour: 10, modalities: ['ONLINE'] },
        { hour: 11, modalities: ['PRESENCIAL'] },
      ],
      excludedDates: ['2026-12-25'],
    });
    expect(config.blocks[0]).toEqual({
      hour: 10,
      modalities: ['ONLINE'],
    });
    expect(config.blocks[1]).toEqual({
      hour: 11,
      modalities: ['PRESENCIAL'],
    });
    expect(config.excludedDates).toEqual(['2026-12-25']);
  });

  it('rejects invalid configurations', () => {
    expect(() => normalizeAvailabilityConfig({ hours: [24] })).toThrow(
      AvailabilityConfigError,
    );
    expect(() => normalizeAvailabilityConfig({ days: [0] })).toThrow(
      AvailabilityConfigError,
    );
    expect(() =>
      normalizeAvailabilityConfig({ sessionDurationMinutes: 60 }),
    ).toThrow(AvailabilityConfigError);
    expect(() =>
      normalizeAvailabilityConfig({ excludedDates: ['25-12-2026'] }),
    ).toThrow(AvailabilityConfigError);
    expect(() =>
      normalizeAvailabilityConfig({
        blocks: [{ hour: 10, modalities: ['TELEPATICA'] }],
      }),
    ).toThrow(AvailabilityConfigError);
  });
});

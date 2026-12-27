import { AvailabilityConfigError } from './appointment.errors';
import { parseDateOnly } from './date-time';

export type AppointmentModality = 'ONLINE' | 'PRESENCIAL';

export interface AvailabilityBlock {
  hour: number;
  modalities: AppointmentModality[];
}

export interface AvailabilityConfig {
  days: number[];
  blocks: AvailabilityBlock[];
  sessionDurationMinutes: number;
  /**
   * Extension point for non-working dates (Chile holidays will be populated
   * by the admin configuration story 2.5).
   */
  excludedDates: string[];
}

export const SESSION_DURATION_MINUTES = 45;
export const MIN_NOTICE_HOURS = 24;
export const MAX_AVAILABILITY_RANGE_DAYS = 62;

export const DEFAULT_DAYS = [1, 2, 3, 4, 5];
export const DEFAULT_HOURS = [10, 11, 12, 13, 14, 15, 16, 17, 18];
export const DEFAULT_MODALITIES: AppointmentModality[] = [
  'ONLINE',
  'PRESENCIAL',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseModalities(value: unknown, field: string): AppointmentModality[] {
  if (value === undefined) {
    return [...DEFAULT_MODALITIES];
  }
  if (!Array.isArray(value) || value.length === 0) {
    throw new AvailabilityConfigError(
      `${field} must be a non-empty array of modalities`,
    );
  }

  const modalities: AppointmentModality[] = [];
  for (const item of value) {
    if (item !== 'ONLINE' && item !== 'PRESENCIAL') {
      throw new AvailabilityConfigError(
        `${field} contains an invalid modality: ${String(item)}`,
      );
    }
    if (!modalities.includes(item)) {
      modalities.push(item);
    }
  }
  return modalities;
}

function parseDays(value: unknown): number[] {
  if (value === undefined) {
    return [...DEFAULT_DAYS];
  }
  if (!Array.isArray(value) || value.length === 0) {
    throw new AvailabilityConfigError(
      'availability.days must be a non-empty array of ISO weekdays (1-7)',
    );
  }

  const days: number[] = [];
  for (const item of value) {
    if (
      typeof item !== 'number' ||
      !Number.isInteger(item) ||
      item < 1 ||
      item > 7
    ) {
      throw new AvailabilityConfigError(
        `availability.days contains an invalid weekday: ${String(item)}`,
      );
    }
    if (!days.includes(item)) {
      days.push(item);
    }
  }
  return days.sort((a, b) => a - b);
}

function parseHour(value: unknown, field: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 23
  ) {
    throw new AvailabilityConfigError(
      `${field} contains an invalid hour: ${String(value)}`,
    );
  }
  return value;
}

function parseBlocks(raw: Record<string, unknown>): AvailabilityBlock[] {
  const blockSource = raw.blocks;
  if (blockSource !== undefined) {
    if (!Array.isArray(blockSource) || blockSource.length === 0) {
      throw new AvailabilityConfigError(
        'availability.blocks must be a non-empty array',
      );
    }

    const blocksByHour = new Map<number, AvailabilityBlock>();
    for (const item of blockSource) {
      if (!isRecord(item)) {
        throw new AvailabilityConfigError(
          'Each availability block must be an object with hour and modalities',
        );
      }
      const hour = parseHour(item.hour, 'availability.blocks');
      const modalities = parseModalities(
        item.modalities,
        'availability.blocks[].modalities',
      );
      blocksByHour.set(hour, { hour, modalities });
    }
    return Array.from(blocksByHour.values()).sort((a, b) => a.hour - b.hour);
  }

  const hoursSource = raw.hours;
  if (hoursSource === undefined) {
    const defaultModalities = parseModalities(
      raw.modalities,
      'availability.modalities',
    );
    return DEFAULT_HOURS.map((hour) => ({
      hour,
      modalities: [...defaultModalities],
    }));
  }
  if (!Array.isArray(hoursSource) || hoursSource.length === 0) {
    throw new AvailabilityConfigError(
      'availability.hours must be a non-empty array of hours (0-23)',
    );
  }

  const defaultModalities = parseModalities(
    raw.modalities,
    'availability.modalities',
  );
  const hours = new Set<number>();
  for (const item of hoursSource) {
    hours.add(parseHour(item, 'availability.hours'));
  }

  return Array.from(hours)
    .sort((a, b) => a - b)
    .map((hour) => ({ hour, modalities: [...defaultModalities] }));
}

function parseExcludedDates(value: unknown): string[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new AvailabilityConfigError(
      'availability.excludedDates must be an array of YYYY-MM-DD dates',
    );
  }

  const dates = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string') {
      throw new AvailabilityConfigError(
        'availability.excludedDates contains a non-string value',
      );
    }
    try {
      parseDateOnly(item);
    } catch {
      throw new AvailabilityConfigError(
        `availability.excludedDates contains an invalid date: ${item}`,
      );
    }
    dates.add(item);
  }
  return Array.from(dates).sort();
}

function parseSessionDuration(raw: Record<string, unknown>): number {
  const value = raw.sessionDurationMinutes;
  if (value === undefined) {
    return SESSION_DURATION_MINUTES;
  }
  if (value !== SESSION_DURATION_MINUTES) {
    throw new AvailabilityConfigError(
      `availability.sessionDurationMinutes must be ${SESSION_DURATION_MINUTES}`,
    );
  }
  return SESSION_DURATION_MINUTES;
}

export function getDefaultAvailabilityConfig(): AvailabilityConfig {
  return {
    days: [...DEFAULT_DAYS],
    blocks: DEFAULT_HOURS.map((hour) => ({
      hour,
      modalities: [...DEFAULT_MODALITIES],
    })),
    sessionDurationMinutes: SESSION_DURATION_MINUTES,
    excludedDates: [],
  };
}

export function normalizeAvailabilityConfig(
  value: unknown,
): AvailabilityConfig {
  if (value === undefined || value === null) {
    return getDefaultAvailabilityConfig();
  }
  if (!isRecord(value)) {
    throw new AvailabilityConfigError(
      'availability configuration must be a JSON object',
    );
  }

  return {
    days: parseDays(value.days),
    blocks: parseBlocks(value),
    sessionDurationMinutes: parseSessionDuration(value),
    excludedDates: parseExcludedDates(value.excludedDates),
  };
}

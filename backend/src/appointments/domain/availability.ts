import { HolidayEntry } from '../../holidays/domain/holiday';
import {
  AppointmentModality,
  AvailabilityConfig,
  MIN_NOTICE_HOURS,
} from './availability-config';
import {
  AppointmentValidationError,
  SlotUnavailableError,
} from './appointment.errors';
import {
  CLINIC_TIMEZONE,
  addDaysToDateOnly,
  formatDateOnlyInZone,
  formatLocalDateTimeWithOffset,
  getIsoWeekday,
  getLocalDateAndHour,
  zonedDateTimeToUtc,
} from './date-time';

export type SlotStatus =
  'AVAILABLE' | 'OCCUPIED' | 'INSUFFICIENT_NOTICE' | 'PAST';

export type DayDisabledReason =
  'NOT_BUSINESS_DAY' | 'EXCLUDED_DATE' | 'HOLIDAY';

export interface BookedRange {
  start: Date;
  end: Date;
}

export interface AvailabilitySlot {
  start: string;
  end: string;
  localTime: string;
  durationMinutes: number;
  available: boolean;
  status: SlotStatus;
  modalities: AppointmentModality[];
}

export interface DayAvailability {
  date: string;
  weekday: number;
  enabled: boolean;
  reason?: DayDisabledReason;
  holidayName?: string;
  slots: AvailabilitySlot[];
}

export interface ValidateBookableSlotInput {
  requestedDate: Date;
  modality: AppointmentModality;
  config: AvailabilityConfig;
  bookedRanges: BookedRange[];
  now: Date;
  holidays?: ReadonlyMap<string, HolidayEntry>;
}

export interface ValidatedBookableSlot {
  start: Date;
  end: Date;
  localDate: string;
  localTime: string;
  durationMinutes: number;
  modalities: AppointmentModality[];
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

export function rangesOverlap(
  firstStart: Date,
  firstEnd: Date,
  secondStart: Date,
  secondEnd: Date,
): boolean {
  return (
    firstStart.getTime() < secondEnd.getTime() &&
    secondStart.getTime() < firstEnd.getTime()
  );
}

export function getDayDisabledReason(
  dateStr: string,
  config: AvailabilityConfig,
  holidays?: ReadonlyMap<string, HolidayEntry>,
): DayDisabledReason | null {
  if (holidays?.has(dateStr)) {
    return 'HOLIDAY';
  }
  if (config.excludedDates.includes(dateStr)) {
    return 'EXCLUDED_DATE';
  }
  const weekday = getIsoWeekday(dateStr);
  if (!config.days.includes(weekday)) {
    return 'NOT_BUSINESS_DAY';
  }
  return null;
}

export function buildDayAvailability(
  dateStr: string,
  config: AvailabilityConfig,
  bookedRanges: BookedRange[],
  now: Date,
  holidays?: ReadonlyMap<string, HolidayEntry>,
): DayAvailability {
  const weekday = getIsoWeekday(dateStr);
  const disabledReason = getDayDisabledReason(dateStr, config, holidays);
  if (disabledReason) {
    const holidayName =
      disabledReason === 'HOLIDAY' ? holidays?.get(dateStr)?.name : undefined;
    return {
      date: dateStr,
      weekday,
      enabled: false,
      reason: disabledReason,
      holidayName,
      slots: [],
    };
  }

  const minimumNoticeMs = MIN_NOTICE_HOURS * HOUR_MS;
  const slots: AvailabilitySlot[] = config.blocks.map((block) => {
    const start = zonedDateTimeToUtc(dateStr, block.hour, 0, CLINIC_TIMEZONE);
    const end = new Date(
      start.getTime() + config.sessionDurationMinutes * MINUTE_MS,
    );
    const isPast = start.getTime() < now.getTime();
    const isOccupied = bookedRanges.some((range) =>
      rangesOverlap(start, end, range.start, range.end),
    );
    const hasInsufficientNotice =
      start.getTime() - now.getTime() < minimumNoticeMs;

    let status: SlotStatus = 'AVAILABLE';
    if (isPast) {
      status = 'PAST';
    } else if (isOccupied) {
      status = 'OCCUPIED';
    } else if (hasInsufficientNotice) {
      status = 'INSUFFICIENT_NOTICE';
    }

    const localParts = getLocalDateAndHour(start, CLINIC_TIMEZONE);
    return {
      start: formatLocalDateTimeWithOffset(start, CLINIC_TIMEZONE),
      end: formatLocalDateTimeWithOffset(end, CLINIC_TIMEZONE),
      localTime: `${localParts.hour
        .toString()
        .padStart(2, '0')}:${localParts.minute.toString().padStart(2, '0')}`,
      durationMinutes: config.sessionDurationMinutes,
      available: status === 'AVAILABLE',
      status,
      modalities: [...block.modalities],
    };
  });

  return {
    date: dateStr,
    weekday,
    enabled: true,
    slots,
  };
}

export function buildCalendarAvailability(
  fromDate: string,
  toDate: string,
  config: AvailabilityConfig,
  bookedRanges: BookedRange[],
  now: Date,
  holidays?: ReadonlyMap<string, HolidayEntry>,
): DayAvailability[] {
  const days: DayAvailability[] = [];
  let current = fromDate;
  while (current <= toDate) {
    days.push(
      buildDayAvailability(current, config, bookedRanges, now, holidays),
    );
    current = addDaysToDateOnly(current, 1);
  }
  return days;
}

export function validateBookableSlot(
  input: ValidateBookableSlotInput,
): ValidatedBookableSlot {
  const { requestedDate, modality, config, bookedRanges, now, holidays } =
    input;

  if (Number.isNaN(requestedDate.getTime())) {
    throw new AppointmentValidationError('La fecha de la cita no es válida');
  }

  const local = getLocalDateAndHour(requestedDate, CLINIC_TIMEZONE);
  if (local.minute !== 0 || local.second !== 0) {
    throw new AppointmentValidationError(
      'Las sesiones comienzan al inicio de la hora',
    );
  }

  const disabledReason = getDayDisabledReason(local.dateStr, config, holidays);
  if (disabledReason) {
    if (disabledReason === 'HOLIDAY') {
      const holidayName = holidays?.get(local.dateStr)?.name;
      throw new AppointmentValidationError(
        holidayName
          ? `No hay atención disponible en la fecha seleccionada por el feriado ${holidayName}`
          : 'No hay atención disponible en la fecha seleccionada por ser feriado',
      );
    }
    throw new AppointmentValidationError(
      disabledReason === 'EXCLUDED_DATE'
        ? 'No hay atención disponible en la fecha seleccionada'
        : 'No hay atención disponible en el día seleccionado',
    );
  }

  const block = config.blocks.find((item) => item.hour === local.hour);
  if (!block) {
    throw new AppointmentValidationError(
      'El horario seleccionado no está dentro del horario de atención',
    );
  }

  const expectedStart = zonedDateTimeToUtc(
    local.dateStr,
    local.hour,
    0,
    CLINIC_TIMEZONE,
  );
  if (expectedStart.getTime() !== requestedDate.getTime()) {
    throw new AppointmentValidationError('La fecha de la cita no es válida');
  }

  if (!block.modalities.includes(modality)) {
    throw new AppointmentValidationError(
      'La modalidad seleccionada no está disponible para este horario',
    );
  }

  const minimumNoticeMs = MIN_NOTICE_HOURS * HOUR_MS;
  if (requestedDate.getTime() - now.getTime() < minimumNoticeMs) {
    throw new AppointmentValidationError(
      'Las citas deben agendarse con al menos 24 horas de anticipación',
    );
  }

  const end = new Date(
    requestedDate.getTime() + config.sessionDurationMinutes * MINUTE_MS,
  );
  const overlapping = bookedRanges.some((range) =>
    rangesOverlap(requestedDate, end, range.start, range.end),
  );
  if (overlapping) {
    throw new SlotUnavailableError(
      'El horario seleccionado ya está ocupado. Por favor elige otro horario',
    );
  }

  return {
    start: requestedDate,
    end,
    localDate: local.dateStr,
    localTime: `${local.hour.toString().padStart(2, '0')}:${local.minute
      .toString()
      .padStart(2, '0')}`,
    durationMinutes: config.sessionDurationMinutes,
    modalities: [...block.modalities],
  };
}

export function describeAppointmentLocalDate(date: Date): {
  localDate: string;
  localTime: string;
} {
  const parts = getLocalDateAndHour(date, CLINIC_TIMEZONE);
  return {
    localDate: formatDateOnlyInZone(date, CLINIC_TIMEZONE),
    localTime: `${parts.hour.toString().padStart(2, '0')}:${parts.minute
      .toString()
      .padStart(2, '0')}`,
  };
}

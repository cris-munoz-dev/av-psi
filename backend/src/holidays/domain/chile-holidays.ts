import {
  CLINIC_TIMEZONE,
  addDaysToDateOnly,
  formatDateOnly,
  formatDateOnlyInZone,
  getIsoWeekday,
  parseDateOnly,
} from '../../appointments/domain/date-time';

export interface CalculatedHoliday {
  date: string;
  name: string;
  type: 'NATIONAL';
  source: 'CALCULATED';
}

interface FixedHoliday {
  month: number;
  day: number;
  name: string;
}

const FIXED_HOLIDAYS: FixedHoliday[] = [
  { month: 1, day: 1, name: 'Año Nuevo' },
  { month: 5, day: 1, name: 'Día Nacional del Trabajo' },
  { month: 5, day: 21, name: 'Día de las Glorias Navales' },
  { month: 7, day: 16, name: 'Día de la Virgen del Carmen' },
  { month: 8, day: 15, name: 'Asunción de la Virgen' },
  { month: 9, day: 18, name: 'Día de la Independencia Nacional' },
  { month: 9, day: 19, name: 'Día de las Glorias del Ejército' },
  { month: 11, day: 1, name: 'Día de Todos los Santos' },
  { month: 12, day: 8, name: 'Inmaculada Concepción' },
  { month: 12, day: 25, name: 'Navidad' },
];

const MIN_SOLSTICE_HOLIDAY_YEAR = 2021;

/**
 * Periodic terms from Meeus, Astronomical Algorithms (Table 27.C), used to
 * calculate the June solstice with enough precision to resolve its local date
 * in America/Santiago.
 */
const SOLSTICE_TERMS: Array<[number, number, number]> = [
  [485, 324.96, 1934.136],
  [203, 337.23, 32964.467],
  [199, 342.08, 20.186],
  [182, 27.85, 445267.112],
  [156, 73.14, 45036.886],
  [136, 171.52, 22518.443],
  [77, 222.54, 65928.934],
  [74, 296.72, 3034.906],
  [70, 243.58, 9037.513],
  [58, 119.81, 33718.147],
  [52, 297.17, 150.678],
  [50, 21.02, 2281.226],
  [45, 247.54, 29929.562],
  [44, 325.15, 31555.956],
  [29, 60.93, 4443.417],
  [18, 155.12, 67555.328],
  [17, 288.79, 4562.452],
  [16, 198.04, 62894.029],
  [14, 199.76, 31436.921],
  [12, 95.39, 14577.848],
  [12, 287.11, 31931.756],
  [12, 320.81, 34777.259],
  [9, 227.73, 1222.114],
  [8, 15.45, 16859.074],
];

function toDateOnly(year: number, month: number, day: number): string {
  return formatDateOnly({ year, month, day });
}

function moveToMonday(dateStr: string): string {
  const weekday = getIsoWeekday(dateStr);
  if (weekday >= 2 && weekday <= 4) {
    return addDaysToDateOnly(dateStr, -(weekday - 1));
  }
  if (weekday === 5) {
    return addDaysToDateOnly(dateStr, 3);
  }
  return dateStr;
}

function getEasterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return toDateOnly(year, month, day);
}

function getJuneSolsticeUtc(year: number): Date {
  const y = (year - 2000) / 1000;
  const jde0 =
    2451716.56767 +
    365241.62603 * y +
    0.00325 * y ** 2 +
    0.00888 * y ** 3 -
    0.0003 * y ** 4;
  const t = (jde0 - 2451545) / 36525;
  const w = ((35999.373 * t - 2.47) * Math.PI) / 180;
  const deltaLambda = 1 + 0.0334 * Math.cos(w) + 0.0007 * Math.cos(2 * w);

  let s = 0;
  for (const [amplitude, phase, frequency] of SOLSTICE_TERMS) {
    s += amplitude * Math.cos(((phase + frequency * t) * Math.PI) / 180);
  }

  const jde = jde0 + (0.00001 * s) / deltaLambda;
  const yearsFrom2000 = year - 2000;
  const deltaTSeconds =
    62.92 + 0.32217 * yearsFrom2000 + 0.005589 * yearsFrom2000 ** 2;
  const julianDayUtc = jde - deltaTSeconds / 86400;
  return new Date((julianDayUtc - 2440587.5) * 86400000);
}

function getIndigenousPeoplesHoliday(year: number): string {
  if (year < MIN_SOLSTICE_HOLIDAY_YEAR) {
    return '';
  }
  // The first commemoration was officially observed on Monday, June 21, 2021.
  if (year === 2021) {
    return '2021-06-21';
  }
  return formatDateOnlyInZone(getJuneSolsticeUtc(year), CLINIC_TIMEZONE);
}

export function getChileHolidaysForYear(year: number): CalculatedHoliday[] {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new RangeError(`Invalid holiday year: ${year}`);
  }

  const holidays = new Map<string, string>();

  for (const fixed of FIXED_HOLIDAYS) {
    holidays.set(toDateOnly(year, fixed.month, fixed.day), fixed.name);
  }

  const easterSunday = getEasterSunday(year);
  holidays.set(addDaysToDateOnly(easterSunday, -2), 'Viernes Santo');
  holidays.set(addDaysToDateOnly(easterSunday, -1), 'Sábado Santo');

  const indigenousPeoples = getIndigenousPeoplesHoliday(year);
  if (indigenousPeoples) {
    holidays.set(indigenousPeoples, 'Día Nacional de los Pueblos Indígenas');
  }

  holidays.set(moveToMonday(toDateOnly(year, 6, 29)), 'San Pedro y San Pablo');
  holidays.set(
    moveToMonday(toDateOnly(year, 10, 12)),
    'Día del Encuentro de Dos Mundos',
  );

  const october31 = toDateOnly(year, 10, 31);
  const october31Weekday = getIsoWeekday(october31);
  if (october31Weekday === 2) {
    holidays.set(
      addDaysToDateOnly(october31, -4),
      'Día Nacional de las Iglesias Evangélicas y Protestantes',
    );
  } else if (october31Weekday === 3) {
    holidays.set(
      addDaysToDateOnly(october31, 2),
      'Día Nacional de las Iglesias Evangélicas y Protestantes',
    );
  } else {
    holidays.set(
      october31,
      'Día Nacional de las Iglesias Evangélicas y Protestantes',
    );
  }

  if (getIsoWeekday(toDateOnly(year, 1, 2)) === 1) {
    holidays.set(toDateOnly(year, 1, 2), 'Feriado adicional de Año Nuevo');
  }
  if (getIsoWeekday(toDateOnly(year, 9, 17)) === 5) {
    holidays.set(
      toDateOnly(year, 9, 17),
      'Feriado adicional de Fiestas Patrias',
    );
  }

  return Array.from(holidays.entries())
    .map(([date, name]) => ({
      date,
      name,
      type: 'NATIONAL' as const,
      source: 'CALCULATED' as const,
    }))
    .sort((first, second) => first.date.localeCompare(second.date));
}

export function getChileHolidaysBetween(
  from: string,
  to: string,
): Map<string, CalculatedHoliday> {
  const fromParts = parseDateOnly(from);
  const toParts = parseDateOnly(to);
  const result = new Map<string, CalculatedHoliday>();

  for (let year = fromParts.year; year <= toParts.year; year += 1) {
    for (const holiday of getChileHolidaysForYear(year)) {
      if (holiday.date >= from && holiday.date <= to) {
        result.set(holiday.date, holiday);
      }
    }
  }

  return result;
}

import {
  getChileHolidaysBetween,
  getChileHolidaysForYear,
} from './chile-holidays';

function getHoliday(year: number, date: string): string | undefined {
  return getChileHolidaysForYear(year).find((holiday) => holiday.date === date)
    ?.name;
}

describe('Chile holiday calculator', () => {
  it('calculates fixed, Easter and special national holidays for 2026', () => {
    const holidays = getChileHolidaysForYear(2026);
    const dates = holidays.map((holiday) => holiday.date);

    expect(dates).toEqual([
      '2026-01-01',
      '2026-04-03',
      '2026-04-04',
      '2026-05-01',
      '2026-05-21',
      '2026-06-21',
      '2026-06-29',
      '2026-07-16',
      '2026-08-15',
      '2026-09-18',
      '2026-09-19',
      '2026-10-12',
      '2026-10-31',
      '2026-11-01',
      '2026-12-08',
      '2026-12-25',
    ]);
    expect(getHoliday(2026, '2026-04-03')).toBe('Viernes Santo');
    expect(getHoliday(2026, '2026-04-04')).toBe('Sábado Santo');
    expect(getHoliday(2026, '2026-06-21')).toBe(
      'Día Nacional de los Pueblos Indígenas',
    );
  });

  it('moves San Pedro y San Pablo and Encuentro de Dos Mundos to Monday', () => {
    expect(getHoliday(2027, '2027-06-28')).toBe('San Pedro y San Pablo');
    expect(getHoliday(2027, '2027-06-29')).toBeUndefined();
    expect(getHoliday(2027, '2027-10-11')).toBe(
      'Día del Encuentro de Dos Mundos',
    );
    expect(getHoliday(2027, '2027-10-12')).toBeUndefined();

    expect(getHoliday(2028, '2028-10-09')).toBe(
      'Día del Encuentro de Dos Mundos',
    );
    expect(getHoliday(2029, '2029-07-02')).toBe('San Pedro y San Pablo');
    expect(getHoliday(2029, '2029-10-15')).toBe(
      'Día del Encuentro de Dos Mundos',
    );
    expect(getHoliday(2025, '2025-06-29')).toBe('San Pedro y San Pablo');
  });

  it('applies the special transfer rule for October 31', () => {
    expect(getHoliday(2023, '2023-10-27')).toBe(
      'Día Nacional de las Iglesias Evangélicas y Protestantes',
    );
    expect(getHoliday(2023, '2023-10-31')).toBeUndefined();
    expect(getHoliday(2029, '2029-11-02')).toBe(
      'Día Nacional de las Iglesias Evangélicas y Protestantes',
    );
    expect(getHoliday(2029, '2029-10-31')).toBeUndefined();
  });

  it('adds the additional holidays from law 20.983 only when they apply', () => {
    expect(getHoliday(2023, '2023-01-02')).toBe(
      'Feriado adicional de Año Nuevo',
    );
    expect(getHoliday(2024, '2024-01-02')).toBeUndefined();
    expect(getHoliday(2027, '2027-09-17')).toBe(
      'Feriado adicional de Fiestas Patrias',
    );
    expect(getHoliday(2026, '2026-09-17')).toBeUndefined();
  });

  it('calculates the National Day of Indigenous Peoples from the winter solstice', () => {
    expect(getHoliday(2021, '2021-06-21')).toBe(
      'Día Nacional de los Pueblos Indígenas',
    );
    expect(getHoliday(2024, '2024-06-20')).toBe(
      'Día Nacional de los Pueblos Indígenas',
    );
    expect(getHoliday(2025, '2025-06-20')).toBe(
      'Día Nacional de los Pueblos Indígenas',
    );
    expect(getHoliday(2026, '2026-06-21')).toBe(
      'Día Nacional de los Pueblos Indígenas',
    );
    expect(getHoliday(2020, '2020-06-20')).toBeUndefined();
  });

  it('returns only holidays inside the requested range, including year boundaries', () => {
    const holidays = getChileHolidaysBetween('2026-12-24', '2027-01-02');

    expect(Array.from(holidays.keys())).toEqual(['2026-12-25', '2027-01-01']);
  });
});

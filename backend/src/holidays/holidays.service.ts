import { Injectable } from '@nestjs/common';
import { Holiday as HolidayRecord, Prisma } from '@prisma/client';
import { PrismaService } from '../shared/services/prisma.service';
import { LoggerService } from '../shared/services/logger.service';
import {
  CLINIC_TIMEZONE,
  countDaysInclusive,
  formatUtcDateOnly,
  getLocalDateAndHour,
  parseDateOnly,
  parseDateOnlyToUtc,
} from '../appointments/domain/date-time';
import {
  getChileHolidaysBetween,
  getChileHolidaysForYear,
} from './domain/chile-holidays';
import {
  HolidayCalendar,
  HolidayEntry,
  HolidaySource,
  HolidayType,
  isHolidayType,
} from './domain/holiday';
import {
  HolidayConflictError,
  HolidayNotFoundError,
  HolidayValidationError,
} from './domain/holiday.errors';
import {
  CreateHolidayDto,
  ListHolidaysQueryDto,
  UpdateHolidayDto,
} from './dto/holiday.dto';

const MIN_YEAR = 2000;
const MAX_YEAR = 2100;
const MAX_QUERY_RANGE_DAYS = 366;

const HOLIDAY_TYPE_PRIORITY: Record<HolidayType, number> = {
  CLINIC_CLOSURE: 0,
  REGIONAL: 1,
  NATIONAL: 2,
};

export interface SyncHolidaysResult {
  year: number;
  total: number;
  created: number;
  updated: number;
  skipped: number;
}

@Injectable()
export class HolidaysService implements HolidayCalendar {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: LoggerService,
  ) {}

  async getHolidaysBetween(
    from: string,
    to: string,
    trx_trace_id: string | null,
  ): Promise<Map<string, HolidayEntry>> {
    this.validateDateRange(from, to);
    this.logger.log(
      `Fetching effective holidays from ${from} to ${to}`,
      null,
      trx_trace_id,
      null,
    );

    const effective = new Map<string, HolidayEntry>();
    for (const [date, holiday] of getChileHolidaysBetween(from, to)) {
      effective.set(date, {
        id: null,
        date,
        name: holiday.name,
        type: holiday.type,
        source: holiday.source,
        active: true,
      });
    }

    const rows = await this.prisma.holiday.findMany({
      where: {
        date: {
          gte: parseDateOnlyToUtc(from),
          lte: parseDateOnlyToUtc(to),
        },
      },
      orderBy: [{ date: 'asc' }, { type: 'asc' }],
    });

    const rowsByDate = new Map<string, HolidayRecord[]>();
    for (const row of rows) {
      const dateStr = formatUtcDateOnly(row.date);
      const existing = rowsByDate.get(dateStr) ?? [];
      existing.push(row);
      rowsByDate.set(dateStr, existing);
    }

    for (const [dateStr, dateRows] of rowsByDate.entries()) {
      const activeRows = dateRows.filter((row) => row.active);
      const suppressesCalculated = dateRows.some(
        (row) => !row.active && row.type === 'NATIONAL',
      );

      if (activeRows.length > 0) {
        const preferred = [...activeRows].sort(
          (first, second) =>
            HOLIDAY_TYPE_PRIORITY[first.type as HolidayType] -
            HOLIDAY_TYPE_PRIORITY[second.type as HolidayType],
        )[0];
        effective.set(dateStr, this.toHolidayEntry(preferred));
      } else if (suppressesCalculated) {
        effective.delete(dateStr);
      }
    }

    return effective;
  }

  async listHolidays(
    query: ListHolidaysQueryDto,
    trx_trace_id: string | null,
  ): Promise<HolidayEntry[]> {
    const { from, to } = this.resolveListRange(query);
    const holidays = await this.getHolidaysBetween(from, to, trx_trace_id);
    return Array.from(holidays.values()).sort((first, second) =>
      first.date.localeCompare(second.date),
    );
  }

  async syncCalculatedHolidays(
    year: number,
    trx_trace_id: string | null,
  ): Promise<SyncHolidaysResult> {
    this.validateYear(year);
    this.logger.log(
      `Syncing calculated Chile holidays for ${year}`,
      null,
      trx_trace_id,
      null,
    );

    const holidays = getChileHolidaysForYear(year);

    return this.prisma.$transaction(async (tx) => {
      let created = 0;
      let updated = 0;
      let skipped = 0;

      for (const holiday of holidays) {
        const date = parseDateOnlyToUtc(holiday.date);
        const existing = await tx.holiday.findUnique({
          where: {
            date_type: {
              date,
              type: 'NATIONAL',
            },
          },
        });

        if (!existing) {
          await tx.holiday.create({
            data: {
              date,
              name: holiday.name,
              type: 'NATIONAL',
              source: 'SYNCED',
              active: true,
            },
          });
          created += 1;
          continue;
        }

        if (existing.source === 'MANUAL') {
          skipped += 1;
          continue;
        }

        await tx.holiday.update({
          where: { id: existing.id },
          data: {
            name: holiday.name,
            source: 'SYNCED',
          },
        });
        updated += 1;
      }

      return {
        year,
        total: holidays.length,
        created,
        updated,
        skipped,
      };
    });
  }

  async createHoliday(
    dto: CreateHolidayDto,
    trx_trace_id: string | null,
  ): Promise<HolidayEntry> {
    this.logger.log(
      `Creating holiday for ${dto.date}`,
      null,
      trx_trace_id,
      null,
    );
    this.validateDateString(dto.date);
    const name = this.validateName(dto.name);
    const type = dto.type ?? 'NATIONAL';
    if (!isHolidayType(type)) {
      throw new HolidayValidationError('El tipo de feriado no es válido');
    }

    try {
      const created = await this.prisma.holiday.create({
        data: {
          date: parseDateOnlyToUtc(dto.date),
          name,
          type,
          source: 'MANUAL',
          active: dto.active ?? true,
        },
      });
      return this.toHolidayEntry(created);
    } catch (error: unknown) {
      this.mapHolidayWriteError(error);
      throw error;
    }
  }

  async updateHoliday(
    id: string,
    dto: UpdateHolidayDto,
    trx_trace_id: string | null,
  ): Promise<HolidayEntry> {
    this.logger.log(`Updating holiday: ${id}`, null, trx_trace_id, null);
    const existing = await this.prisma.holiday.findUnique({ where: { id } });
    if (!existing) {
      throw new HolidayNotFoundError('El feriado no existe');
    }

    const data: Prisma.HolidayUpdateInput = {
      source: 'MANUAL',
    };
    if (dto.date !== undefined) {
      this.validateDateString(dto.date);
      data.date = parseDateOnlyToUtc(dto.date);
    }
    if (dto.name !== undefined) {
      data.name = this.validateName(dto.name);
    }
    if (dto.type !== undefined) {
      if (!isHolidayType(dto.type)) {
        throw new HolidayValidationError('El tipo de feriado no es válido');
      }
      data.type = dto.type;
    }
    if (dto.active !== undefined) {
      data.active = dto.active;
    }

    try {
      const updated = await this.prisma.holiday.update({
        where: { id },
        data,
      });
      return this.toHolidayEntry(updated);
    } catch (error: unknown) {
      this.mapHolidayWriteError(error);
      throw error;
    }
  }

  async deleteHoliday(id: string, trx_trace_id: string | null): Promise<void> {
    this.logger.log(`Deleting holiday: ${id}`, null, trx_trace_id, null);
    const existing = await this.prisma.holiday.findUnique({ where: { id } });
    if (!existing) {
      throw new HolidayNotFoundError('El feriado no existe');
    }
    await this.prisma.holiday.delete({ where: { id } });
  }

  private resolveListRange(query: ListHolidaysQueryDto): {
    from: string;
    to: string;
  } {
    if (query.from !== undefined || query.to !== undefined) {
      if (!query.from || !query.to) {
        throw new HolidayValidationError(
          'Debes indicar tanto from como to para consultar un rango',
        );
      }
      this.validateDateRange(query.from, query.to);
      if (countDaysInclusive(query.from, query.to) > MAX_QUERY_RANGE_DAYS) {
        throw new HolidayValidationError(
          `El rango de consulta no puede superar ${MAX_QUERY_RANGE_DAYS} días`,
        );
      }
      return { from: query.from, to: query.to };
    }

    const currentYear = Number(
      getLocalDateAndHour(new Date(), CLINIC_TIMEZONE).dateStr.slice(0, 4),
    );
    const year = query.year ?? currentYear;
    this.validateYear(year);
    return {
      from: `${year.toString().padStart(4, '0')}-01-01`,
      to: `${year.toString().padStart(4, '0')}-12-31`,
    };
  }

  private validateDateRange(from: string, to: string): void {
    this.validateDateString(from);
    this.validateDateString(to);
    if (from > to) {
      throw new HolidayValidationError(
        'La fecha inicial del rango no puede ser posterior a la fecha final',
      );
    }
  }

  private validateDateString(dateStr: string): void {
    try {
      parseDateOnly(dateStr);
    } catch {
      throw new HolidayValidationError(
        'La fecha debe tener el formato YYYY-MM-DD y ser válida',
      );
    }
  }

  private validateYear(year: number): void {
    if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) {
      throw new HolidayValidationError(
        `El año debe estar entre ${MIN_YEAR} y ${MAX_YEAR}`,
      );
    }
  }

  private validateName(name: string): string {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new HolidayValidationError('El nombre del feriado es obligatorio');
    }
    return trimmed;
  }

  private toHolidayEntry(row: HolidayRecord): HolidayEntry {
    return {
      id: row.id,
      date: formatUtcDateOnly(row.date),
      name: row.name,
      type: row.type as HolidayType,
      source: row.source as HolidaySource,
      active: row.active,
    };
  }

  private mapHolidayWriteError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new HolidayConflictError(
        'Ya existe un feriado para esa fecha y tipo',
      );
    }
    throw error;
  }
}

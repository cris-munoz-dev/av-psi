import { Prisma } from '@prisma/client';
import { PrismaService } from '../shared/services/prisma.service';
import { LoggerService } from '../shared/services/logger.service';
import { formatUtcDateOnly } from '../appointments/domain/date-time';
import {
  HolidayConflictError,
  HolidayNotFoundError,
  HolidayValidationError,
} from './domain/holiday.errors';
import { HolidaysService } from './holidays.service';

interface HolidayDelegateMock {
  findMany: jest.Mock;
  findUnique: jest.Mock;
  create: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
}

interface HolidayTxMock {
  holiday: {
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
}

function createMocks() {
  const tx: HolidayTxMock = {
    holiday: {
      findUnique: jest.fn(),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
    },
  };

  const holiday: HolidayDelegateMock = {
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  const prisma = {
    holiday,
    $transaction: jest.fn(
      async (callback: (client: HolidayTxMock) => Promise<unknown>) =>
        callback(tx),
    ),
  };

  const logger = {
    log: jest.fn(),
    error: jest.fn(),
  };

  const service = new HolidaysService(
    prisma as unknown as PrismaService,
    logger as unknown as LoggerService,
  );

  return { service, prisma, holiday, tx };
}

function buildRow(
  overrides: Partial<{
    id: string;
    date: Date;
    name: string;
    type: 'NATIONAL' | 'REGIONAL' | 'CLINIC_CLOSURE';
    source: 'CALCULATED' | 'SYNCED' | 'MANUAL';
    active: boolean;
  }>,
) {
  return {
    id: 'holiday-1',
    date: new Date('2026-12-25T00:00:00.000Z'),
    name: 'Navidad',
    type: 'NATIONAL' as const,
    source: 'SYNCED' as const,
    active: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('HolidaysService', () => {
  it('returns calculated holidays when there are no database overrides', async () => {
    const { service, holiday } = createMocks();

    const result = await service.getHolidaysBetween(
      '2026-12-25',
      '2026-12-25',
      'trace-1',
    );

    expect(holiday.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          date: {
            gte: new Date('2026-12-25T00:00:00.000Z'),
            lte: new Date('2026-12-25T00:00:00.000Z'),
          },
        },
      }),
    );
    expect(result.get('2026-12-25')).toMatchObject({
      id: null,
      date: '2026-12-25',
      name: 'Navidad',
      source: 'CALCULATED',
      active: true,
    });
  });

  it('merges manual holidays and respects inactive overrides', async () => {
    const { service, holiday } = createMocks();
    holiday.findMany.mockResolvedValue([
      buildRow({
        id: 'national-off',
        date: new Date('2026-12-25T00:00:00.000Z'),
        active: false,
        source: 'MANUAL',
      }),
      buildRow({
        id: 'closure-1',
        date: new Date('2026-12-26T00:00:00.000Z'),
        name: 'Cierre interno',
        type: 'CLINIC_CLOSURE',
        active: true,
        source: 'MANUAL',
      }),
    ]);

    const result = await service.getHolidaysBetween(
      '2026-12-25',
      '2026-12-26',
      'trace-1',
    );

    expect(result.has('2026-12-25')).toBe(false);
    expect(result.get('2026-12-26')).toMatchObject({
      id: 'closure-1',
      name: 'Cierre interno',
      type: 'CLINIC_CLOSURE',
      source: 'MANUAL',
    });
  });

  it('prefers clinic closures when multiple active holidays share a date', async () => {
    const { service, holiday } = createMocks();
    holiday.findMany.mockResolvedValue([
      buildRow({ id: 'national-1', type: 'NATIONAL' }),
      buildRow({
        id: 'closure-1',
        type: 'CLINIC_CLOSURE',
        name: 'Cierre interno',
      }),
    ]);

    const result = await service.getHolidaysBetween(
      '2026-12-25',
      '2026-12-25',
      'trace-1',
    );

    expect(result.get('2026-12-25')?.type).toBe('CLINIC_CLOSURE');
  });

  it('syncs calculated holidays while skipping manual records and preserving active flags', async () => {
    const { service, tx } = createMocks();
    tx.holiday.findUnique.mockImplementation(
      async ({
        where,
      }: {
        where: { date_type: { date: Date; type: string } };
      }) => {
        const dateStr = formatUtcDateOnly(where.date_type.date);
        if (dateStr === '2026-01-01') {
          return buildRow({
            id: 'manual-1',
            date: where.date_type.date,
            source: 'MANUAL',
          });
        }
        if (dateStr === '2026-12-25') {
          return buildRow({
            id: 'synced-1',
            date: where.date_type.date,
            source: 'SYNCED',
            active: false,
          });
        }
        return null;
      },
    );

    const result = await service.syncCalculatedHolidays(2026, 'trace-1');

    expect(result).toEqual({
      year: 2026,
      total: 16,
      created: 14,
      updated: 1,
      skipped: 1,
    });
    expect(tx.holiday.create).toHaveBeenCalledTimes(14);
    expect(tx.holiday.update).toHaveBeenCalledWith({
      where: { id: 'synced-1' },
      data: { name: 'Navidad', source: 'SYNCED' },
    });
  });

  it('creates manual holidays and validates their input', async () => {
    const { service, holiday } = createMocks();
    holiday.create.mockResolvedValue(
      buildRow({
        id: 'manual-2',
        date: new Date('2026-12-31T00:00:00.000Z'),
        name: 'Cierre de fin de año',
        type: 'CLINIC_CLOSURE',
        source: 'MANUAL',
      }),
    );

    const created = await service.createHoliday(
      {
        date: '2026-12-31',
        name: '  Cierre de fin de año  ',
        type: 'CLINIC_CLOSURE',
      },
      'trace-1',
    );

    expect(created).toMatchObject({
      id: 'manual-2',
      name: 'Cierre de fin de año',
      type: 'CLINIC_CLOSURE',
      source: 'MANUAL',
    });

    await expect(
      service.createHoliday({ date: '31-12-2026', name: 'Cierre' }, 'trace-1'),
    ).rejects.toBeInstanceOf(HolidayValidationError);
    await expect(
      service.createHoliday({ date: '2026-12-31', name: '   ' }, 'trace-1'),
    ).rejects.toBeInstanceOf(HolidayValidationError);
  });

  it('maps duplicate holidays to a conflict error', async () => {
    const { service, holiday } = createMocks();
    holiday.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Duplicate', {
        code: 'P2002',
        clientVersion: '6.19.3',
      }),
    );

    await expect(
      service.createHoliday({ date: '2026-12-25', name: 'Navidad' }, 'trace-1'),
    ).rejects.toBeInstanceOf(HolidayConflictError);
  });

  it('marks updated records as manual so syncs preserve admin overrides', async () => {
    const { service, holiday } = createMocks();
    const existing = buildRow({ id: 'synced-1', source: 'SYNCED' });
    holiday.findUnique.mockResolvedValue(existing);
    holiday.update.mockResolvedValue({
      ...existing,
      active: false,
      source: 'MANUAL',
    });

    const updated = await service.updateHoliday(
      'synced-1',
      { active: false },
      'trace-1',
    );

    expect(holiday.update).toHaveBeenCalledWith({
      where: { id: 'synced-1' },
      data: { source: 'MANUAL', active: false },
    });
    expect(updated.active).toBe(false);
    expect(updated.source).toBe('MANUAL');
  });

  it('throws not found when updating or deleting a missing holiday', async () => {
    const { service, holiday } = createMocks();
    holiday.findUnique.mockResolvedValue(null);

    await expect(
      service.updateHoliday('missing', { name: 'Nuevo' }, 'trace-1'),
    ).rejects.toBeInstanceOf(HolidayNotFoundError);
    await expect(
      service.deleteHoliday('missing', 'trace-1'),
    ).rejects.toBeInstanceOf(HolidayNotFoundError);
  });
});

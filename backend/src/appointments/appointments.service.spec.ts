import { AppointmentsService } from './appointments.service';
import { PrismaService } from '../shared/services/prisma.service';
import { CryptoService } from '../shared/services/crypto.service';
import { LoggerService } from '../shared/services/logger.service';
import { SettingsService } from '../settings/settings.service';
import { HolidaysService } from '../holidays/holidays.service';
import { IEmailPort } from '../emails/ports/email.port';
import {
  AppointmentNotFoundError,
  AppointmentValidationError,
  SlotUnavailableError,
} from './domain/appointment.errors';
import { zonedDateTimeToUtc } from './domain/date-time';

interface TxMock {
  $queryRaw: jest.Mock;
  appointment: {
    findMany: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  patient: {
    findUnique: jest.Mock;
    create: jest.Mock;
  };
  user: {
    findUnique: jest.Mock;
    create: jest.Mock;
  };
}

function createMocks() {
  const tx: TxMock = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    appointment: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
    },
    patient: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  };

  const prisma = {
    appointment: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn(
      async (callback: (client: TxMock) => Promise<unknown>) => {
        return callback(tx);
      },
    ),
  };

  const settings = {
    findSetting: jest.fn().mockResolvedValue(null),
  };

  const crypto = {
    encrypt: jest.fn((text: string) => `encrypted:${text}`),
    decrypt: jest.fn((text: string) => text.replace('encrypted:', '')),
    hash: jest.fn((text: string) => `hash:${text}`),
  };

  const logger = {
    log: jest.fn(),
    error: jest.fn(),
  };

  const holidays = {
    getHolidaysBetween: jest.fn().mockResolvedValue(new Map<string, never>()),
  };

  const emailPort = {
    sendEmail: jest.fn().mockResolvedValue(true),
  };

  const service = new AppointmentsService(
    prisma as unknown as PrismaService,
    crypto as unknown as CryptoService,
    logger as unknown as LoggerService,
    settings as unknown as SettingsService,
    holidays as unknown as HolidaysService,
    emailPort as unknown as IEmailPort,
  );

  return { service, prisma, settings, holidays, tx, emailPort };
}

function buildAppointment(start: Date) {
  return {
    id: 'appointment-1',
    patientId: 'patient-1',
    date: start,
    durationMins: 45,
    modality: 'ONLINE',
    notesEncrypted: null,
    status: 'BOOKED',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('AppointmentsService', () => {
  it('returns calendar availability with 45 minute slots and no bookings', async () => {
    const { service, prisma, settings } = createMocks();
    settings.findSetting.mockResolvedValue({
      days: [1, 2, 3, 4, 5],
      hours: [10, 18],
    });

    const result = await service.getAvailability(
      { date: '2030-01-07' },
      'trace-1',
    );

    expect(prisma.appointment.findMany).toHaveBeenCalled();
    expect(result.timezone).toBe('America/Santiago');
    expect(result.durationMinutes).toBe(45);
    expect(result.days).toHaveLength(1);
    expect(result.days[0].slots.map((slot) => slot.localTime)).toEqual([
      '10:00',
      '18:00',
    ]);
    expect(
      result.days[0].slots.every((slot) => slot.durationMinutes === 45),
    ).toBe(true);
  });

  it('disables holiday dates and exposes the holiday name', async () => {
    const { service, settings, holidays } = createMocks();
    settings.findSetting.mockResolvedValue({
      days: [1, 2, 3, 4, 5],
      hours: [10, 18],
    });
    holidays.getHolidaysBetween.mockResolvedValue(
      new Map([
        [
          '2030-01-07',
          {
            id: null,
            date: '2030-01-07',
            name: 'Feriado de prueba',
            type: 'NATIONAL',
            source: 'CALCULATED',
            active: true,
          },
        ],
      ]),
    );

    const result = await service.getAvailability(
      { date: '2030-01-07' },
      'trace-1',
    );

    expect(result.days[0].enabled).toBe(false);
    expect(result.days[0].reason).toBe('HOLIDAY');
    expect(result.days[0].holidayName).toBe('Feriado de prueba');
    expect(result.days[0].slots).toEqual([]);
  });

  it('rejects booking a holiday before opening a transaction', async () => {
    const { service, prisma, holidays } = createMocks();
    holidays.getHolidaysBetween.mockResolvedValue(
      new Map([
        [
          '2030-01-07',
          {
            id: null,
            date: '2030-01-07',
            name: 'Feriado de prueba',
            type: 'NATIONAL',
            source: 'CALCULATED',
            active: true,
          },
        ],
      ]),
    );

    await expect(
      service.bookAppointment(
        {
          patientId: 'patient-1',
          date: '2030-01-07T10:00:00-03:00',
          modality: 'ONLINE',
        },
        'trace-1',
      ),
    ).rejects.toBeInstanceOf(AppointmentValidationError);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects invalid or oversized availability ranges', async () => {
    const { service } = createMocks();

    await expect(
      service.getAvailability({ from: '2030-01-01' }, 'trace-1'),
    ).rejects.toBeInstanceOf(AppointmentValidationError);
    await expect(
      service.getAvailability(
        { from: '2030-03-01', to: '2030-01-01' },
        'trace-1',
      ),
    ).rejects.toBeInstanceOf(AppointmentValidationError);
    await expect(
      service.getAvailability(
        { from: '2030-01-01', to: '2030-12-31' },
        'trace-1',
      ),
    ).rejects.toBeInstanceOf(AppointmentValidationError);
  });

  it('rejects bookings with less than 24 hours of notice before opening a transaction', async () => {
    const { service, prisma } = createMocks();
    const tomorrow = new Date(Date.now() + 2 * 60 * 60 * 1000);

    await expect(
      service.bookAppointment(
        {
          patientId: 'patient-1',
          date: tomorrow.toISOString(),
          modality: 'ONLINE',
        },
        'trace-1',
      ),
    ).rejects.toBeInstanceOf(AppointmentValidationError);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('books a valid slot inside a transaction and returns local date/time', async () => {
    const { service, prisma, tx } = createMocks();
    const slotStart = zonedDateTimeToUtc('2030-01-07', 10);
    tx.appointment.create.mockResolvedValue(buildAppointment(slotStart));

    const result = await service.bookAppointment(
      {
        patientId: 'patient-1',
        date: `2030-01-07T10:00:00-03:00`,
        modality: 'ONLINE',
      },
      'trace-1',
    );

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.appointment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          patientId: 'patient-1',
          durationMins: 45,
          modality: 'ONLINE',
        }),
      }),
    );
    expect(result.localDate).toBe('2030-01-07');
    expect(result.localTime).toBe('10:00');
    expect(result.timezone).toBe('America/Santiago');
  });

  it('rejects a slot that is already occupied inside the transaction', async () => {
    const { service, tx } = createMocks();
    const slotStart = zonedDateTimeToUtc('2030-01-07', 10);
    tx.appointment.findMany.mockResolvedValue([
      { date: slotStart, durationMins: 45 },
    ]);

    await expect(
      service.bookAppointment(
        {
          patientId: 'patient-1',
          date: `2030-01-07T10:00:00-03:00`,
          modality: 'ONLINE',
        },
        'trace-1',
      ),
    ).rejects.toBeInstanceOf(SlotUnavailableError);
    expect(tx.appointment.create).not.toHaveBeenCalled();
  });

  it('public booking reuses an existing patient found by RUT hash', async () => {
    const { service, tx } = createMocks();
    const slotStart = zonedDateTimeToUtc('2030-01-07', 11);
    tx.patient.findUnique.mockResolvedValue({
      id: 'patient-1',
      user: { email: 'paciente@example.com' },
    });
    tx.appointment.create.mockResolvedValue({
      ...buildAppointment(slotStart),
      notesEncrypted: 'encrypted:Motivo de consulta: Ansiedad',
    });

    const result = await service.publicBookAppointment(
      {
        rut: '12.345.678-9',
        date: '2030-01-07T11:00:00-03:00',
        modality: 'ONLINE',
        reason: 'Ansiedad',
      },
      'trace-2',
    );

    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.patient.create).not.toHaveBeenCalled();
    expect(tx.appointment.create).toHaveBeenCalled();
    expect(result.localDate).toBe('2030-01-07');
    expect(result.localTime).toBe('11:00');
  });

  it('public booking requires new patient data when RUT is unknown', async () => {
    const { service, tx } = createMocks();
    const slotStart = zonedDateTimeToUtc('2030-01-07', 11);
    tx.patient.findUnique.mockResolvedValue(null);

    await expect(
      service.publicBookAppointment(
        {
          rut: '11.111.111-1',
          date: '2030-01-07T11:00:00-03:00',
          modality: 'PRESENCIAL',
        },
        'trace-3',
      ),
    ).rejects.toBeInstanceOf(AppointmentValidationError);

    tx.user.findUnique.mockResolvedValue(null);
    tx.user.create.mockResolvedValue({
      id: 'user-1',
      email: 'ana@example.com',
    });
    tx.patient.create.mockResolvedValue({
      id: 'patient-new',
      user: { email: 'ana@example.com' },
    });
    tx.appointment.create.mockResolvedValue(buildAppointment(slotStart));

    await expect(
      service.publicBookAppointment(
        {
          rut: '11.111.111-1',
          date: '2030-01-07T11:00:00-03:00',
          modality: 'PRESENCIAL',
          newPatient: {
            firstName: 'Ana',
            lastName: 'Pérez',
            email: 'ana@example.com',
            phone: '+56912345678',
            dob: '1990-05-10',
          },
        },
        'trace-3',
      ),
    ).resolves.toMatchObject({ localTime: '11:00' });
    expect(tx.patient.create).toHaveBeenCalled();
    expect(tx.appointment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          durationMins: 45,
          modality: 'PRESENCIAL',
          patientId: 'patient-new',
        }),
      }),
    );
  });

  it('admin reschedule validates the new slot and notifies the patient', async () => {
    const { service, prisma, tx, emailPort } = createMocks();
    const currentStart = zonedDateTimeToUtc('2030-01-07', 10);
    const nextStart = zonedDateTimeToUtc('2030-01-08', 11);
    const existing = {
      ...buildAppointment(currentStart),
      patient: {
        firstName: 'Ana',
        user: { email: 'ana@example.com' },
      },
    };
    const updated = {
      ...buildAppointment(nextStart),
      status: 'RESCHEDULED',
      notesEncrypted: null,
    };
    prisma.appointment.findUnique.mockResolvedValue(existing);
    tx.appointment.update.mockResolvedValue(updated);

    const result = await service.adminUpdateAppointment(
      'appointment-1',
      {
        date: '2030-01-08T11:00:00-03:00',
        status: 'RESCHEDULED',
        reason: 'Cambio solicitado por la paciente',
      },
      'trace-4',
    );

    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.appointment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { not: 'appointment-1' },
        }),
      }),
    );
    expect(result.localDate).toBe('2030-01-08');
    expect(result.localTime).toBe('11:00');
    expect(emailPort.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'ana@example.com',
        subject: 'Tu cita fue actualizada',
      }),
      'trace-4',
    );
  });

  it('admin update rejects a holiday date and missing appointments', async () => {
    const { service, prisma, holidays } = createMocks();
    const currentStart = zonedDateTimeToUtc('2030-01-07', 10);
    prisma.appointment.findUnique.mockResolvedValue({
      ...buildAppointment(currentStart),
      patient: { firstName: 'Ana', user: { email: 'ana@example.com' } },
    });
    holidays.getHolidaysBetween.mockResolvedValue(
      new Map([
        [
          '2030-01-08',
          {
            id: null,
            date: '2030-01-08',
            name: 'Feriado de prueba',
            type: 'NATIONAL',
            source: 'CALCULATED',
            active: true,
          },
        ],
      ]),
    );

    await expect(
      service.adminUpdateAppointment(
        'appointment-1',
        { date: '2030-01-08T10:00:00-03:00' },
        'trace-5',
      ),
    ).rejects.toBeInstanceOf(AppointmentValidationError);

    prisma.appointment.findUnique.mockResolvedValue(null);
    await expect(
      service.adminUpdateAppointment(
        'missing',
        { status: 'CANCELLED' },
        'trace-6',
      ),
    ).rejects.toBeInstanceOf(AppointmentNotFoundError);
  });
});

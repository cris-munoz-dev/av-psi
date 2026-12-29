import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Appointment, ApptStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../shared/services/prisma.service';
import { CryptoService } from '../shared/services/crypto.service';
import { LoggerService } from '../shared/services/logger.service';
import { SettingsService } from '../settings/settings.service';
import { HolidayEntry } from '../holidays/domain/holiday';
import { HolidaysService } from '../holidays/holidays.service';
import { EMAIL_PORT, IEmailPort } from '../emails/ports/email.port';
import {
  BookAppointmentDto,
  AdminUpdateAppointmentDto,
  PublicBookAppointmentDto,
} from './dto/appointment.dto';
import {
  AvailabilityConfig,
  MAX_AVAILABILITY_RANGE_DAYS,
  normalizeAvailabilityConfig,
} from './domain/availability-config';
import {
  BookedRange,
  buildCalendarAvailability,
  describeAppointmentLocalDate,
  validateBookableSlot,
} from './domain/availability';
import {
  AppointmentNotFoundError,
  AppointmentValidationError,
  SlotUnavailableError,
} from './domain/appointment.errors';
import {
  CLINIC_TIMEZONE,
  countDaysInclusive,
  endOfLocalDayUtc,
  getLocalDateAndHour,
  parseDateOnly,
  startOfLocalDayUtc,
} from './domain/date-time';

export interface AvailabilityQuery {
  date?: string;
  from?: string;
  to?: string;
}

export interface CalendarAvailabilityResponse {
  timezone: string;
  durationMinutes: number;
  from: string;
  to: string;
  days: ReturnType<typeof buildCalendarAvailability>;
}

export type BookedAppointment = Appointment & {
  localDate: string;
  localTime: string;
  timezone: string;
};

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly logger: LoggerService,
    private readonly settings: SettingsService,
    private readonly holidays: HolidaysService,
    @Inject(EMAIL_PORT) private readonly emailPort: IEmailPort,
  ) {}

  async findAll(trx_trace_id: string | null) {
    this.logger.log('Fetching all appointments', null, trx_trace_id, null);
    const appointments = await this.prisma.appointment.findMany({
      include: {
        patient: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
      orderBy: { date: 'asc' },
    });

    return appointments.map((app) => ({
      ...app,
      notesDecrypted: app.notesEncrypted
        ? this.crypto.decrypt(app.notesEncrypted)
        : null,
      notesEncrypted: undefined, // Don't send ciphertext to frontend
      ...describeAppointmentLocalDate(app.date),
      timezone: CLINIC_TIMEZONE,
    }));
  }

  async getAvailability(
    query: AvailabilityQuery,
    trx_trace_id: string | null,
  ): Promise<CalendarAvailabilityResponse> {
    const { from, to } = this.resolveAvailabilityRange(query);

    this.logger.log(
      `Fetching availability from ${from} to ${to}`,
      null,
      trx_trace_id,
      null,
    );

    const config = await this.loadAvailabilityConfig(trx_trace_id);
    const rangeStart = startOfLocalDayUtc(from);
    const rangeEnd = endOfLocalDayUtc(to);
    const now = new Date();

    const [appointments, holidays] = await Promise.all([
      this.prisma.appointment.findMany({
        where: {
          date: { gte: rangeStart, lte: rangeEnd },
          status: { in: [ApptStatus.BOOKED, ApptStatus.RESCHEDULED] },
        },
        select: { date: true, durationMins: true },
      }),
      this.holidays.getHolidaysBetween(from, to, trx_trace_id),
    ]);
    const bookedRanges: BookedRange[] = appointments.map((appointment) => ({
      start: appointment.date,
      end: new Date(
        appointment.date.getTime() + appointment.durationMins * 60 * 1000,
      ),
    }));

    const days = buildCalendarAvailability(
      from,
      to,
      config,
      bookedRanges,
      now,
      holidays,
    );

    return {
      timezone: CLINIC_TIMEZONE,
      durationMinutes: config.sessionDurationMinutes,
      from,
      to,
      days,
    };
  }

  async bookAppointment(
    dto: BookAppointmentDto,
    trx_trace_id: string | null,
  ): Promise<BookedAppointment> {
    this.logger.log(
      `Booking appointment for patient: ${dto.patientId}`,
      null,
      trx_trace_id,
      null,
    );

    const config = await this.loadAvailabilityConfig(trx_trace_id);
    const requestedDate = new Date(dto.date);
    const holidays = await this.loadHolidaysForInstant(
      requestedDate,
      trx_trace_id,
    );

    // Fail fast on invalid schedule/modality/notice before taking a slot lock.
    const preliminary = validateBookableSlot({
      requestedDate,
      modality: dto.modality,
      config,
      bookedRanges: [],
      now: new Date(),
      holidays,
    });

    const appointment = await this.prisma.$transaction(async (tx) => {
      await this.acquireSlotLock(tx, preliminary.start);
      const bookedRanges = await this.getBookedRangesForDay(
        tx,
        preliminary.localDate,
      );
      const slot = validateBookableSlot({
        requestedDate,
        modality: dto.modality,
        config,
        bookedRanges,
        now: new Date(),
        holidays,
      });

      try {
        return await tx.appointment.create({
          data: {
            patientId: dto.patientId,
            date: requestedDate,
            durationMins: slot.durationMinutes,
            modality: dto.modality,
            status: ApptStatus.BOOKED,
          },
        });
      } catch (error: unknown) {
        this.mapAppointmentWriteError(error);
        throw error;
      }
    });

    return this.withLocalDate(appointment);
  }

  async cancelAppointment(
    id: string,
    trx_trace_id: string | null,
  ): Promise<Appointment> {
    this.logger.log(`Cancelling appointment: ${id}`, null, trx_trace_id, null);
    return this.prisma.appointment.update({
      where: { id },
      data: { status: ApptStatus.CANCELLED },
    });
  }

  async adminUpdateAppointment(
    id: string,
    dto: AdminUpdateAppointmentDto,
    trx_trace_id: string | null,
  ): Promise<BookedAppointment> {
    this.logger.log(
      `Admin updating appointment: ${id}`,
      null,
      trx_trace_id,
      null,
    );

    const existing = await this.prisma.appointment.findUnique({
      where: { id },
      include: {
        patient: {
          include: {
            user: { select: { email: true } },
          },
        },
      },
    });
    if (!existing) {
      throw new AppointmentNotFoundError('La cita no existe');
    }

    const nextDate =
      dto.date !== undefined ? new Date(dto.date) : existing.date;
    if (Number.isNaN(nextDate.getTime())) {
      throw new AppointmentValidationError('La fecha de la cita no es válida');
    }
    const nextStatus = dto.status ?? existing.status;
    const nextModality = dto.modality ?? existing.modality;
    const dateChanged = nextDate.getTime() !== existing.date.getTime();
    const modalityChanged = nextModality !== existing.modality;
    const statusChanged = nextStatus !== existing.status;
    const scheduleChanged = dateChanged || modalityChanged;
    const wasInactive =
      existing.status === ApptStatus.CANCELLED ||
      existing.status === ApptStatus.COMPLETED;
    const nextIsActive =
      nextStatus === ApptStatus.BOOKED || nextStatus === ApptStatus.RESCHEDULED;
    const requiresScheduleValidation =
      (scheduleChanged || (wasInactive && nextIsActive)) && nextIsActive;

    const buildUpdateData = (): Prisma.AppointmentUpdateInput => {
      const data: Prisma.AppointmentUpdateInput = {};
      if (dateChanged) data.date = nextDate;
      if (statusChanged) data.status = nextStatus;
      if (modalityChanged) data.modality = nextModality;
      if (dto.privateNotes !== undefined) {
        data.notesEncrypted = dto.privateNotes
          ? this.crypto.encrypt(dto.privateNotes)
          : null;
      }
      return data;
    };

    let updated: Appointment;
    if (requiresScheduleValidation) {
      const config = await this.loadAvailabilityConfig(trx_trace_id);
      const holidays = await this.loadHolidaysForInstant(
        nextDate,
        trx_trace_id,
      );
      const preliminary = validateBookableSlot({
        requestedDate: nextDate,
        modality: nextModality,
        config,
        bookedRanges: [],
        now: new Date(),
        holidays,
      });

      updated = await this.prisma.$transaction(async (tx) => {
        await this.acquireSlotLock(tx, preliminary.start);
        const bookedRanges = await this.getBookedRangesForDay(
          tx,
          preliminary.localDate,
          existing.id,
        );
        validateBookableSlot({
          requestedDate: nextDate,
          modality: nextModality,
          config,
          bookedRanges,
          now: new Date(),
          holidays,
        });
        return tx.appointment.update({
          where: { id },
          data: buildUpdateData(),
        });
      });
    } else {
      updated = await this.prisma.appointment.update({
        where: { id },
        data: buildUpdateData(),
      });
    }

    if (scheduleChanged || statusChanged) {
      const result = this.withLocalDate(updated);
      const reason = dto.reason?.trim();
      const statusLabel = this.describeStatus(nextStatus);
      const modalityLabel = nextModality === 'ONLINE' ? 'Online' : 'Presencial';
      const subject =
        nextStatus === ApptStatus.CANCELLED && statusChanged
          ? 'Tu cita fue cancelada'
          : 'Tu cita fue actualizada';
      const reasonHtml = reason
        ? `<p><strong>Motivo:</strong> ${this.escapeHtml(reason)}</p>`
        : '';
      const sent = await this.emailPort.sendEmail(
        {
          to: existing.patient.user.email,
          subject,
          html: `
            <h2>${subject}</h2>
            <p>Hola ${this.escapeHtml(existing.patient.firstName)},</p>
            <p>Tu cita en la consulta de Alejandra Valenzuela fue actualizada.</p>
            <ul>
              <li><strong>Fecha:</strong> ${result.localDate}</li>
              <li><strong>Hora:</strong> ${result.localTime} h (hora de Chile)</li>
              <li><strong>Modalidad:</strong> ${modalityLabel}</li>
              <li><strong>Estado:</strong> ${statusLabel}</li>
            </ul>
            ${reasonHtml}
            <p>Si tienes dudas, responde a este correo.</p>
          `,
        },
        trx_trace_id,
      );
      this.logger.log(
        `[EMAIL] Admin appointment update notification ${sent ? 'sent' : 'not sent'} for ${existing.patient.user.email}`,
        null,
        trx_trace_id,
        null,
      );
    }

    return this.withLocalDate(updated);
  }

  async publicBookAppointment(
    dto: PublicBookAppointmentDto,
    trx_trace_id: string | null,
  ): Promise<BookedAppointment> {
    this.logger.log(
      'Public booking appointment for RUT',
      null,
      trx_trace_id,
      null,
    );

    const config = await this.loadAvailabilityConfig(trx_trace_id);
    const requestedDate = new Date(dto.date);
    const holidays = await this.loadHolidaysForInstant(
      requestedDate,
      trx_trace_id,
    );
    const preliminary = validateBookableSlot({
      requestedDate,
      modality: dto.modality,
      config,
      bookedRanges: [],
      now: new Date(),
      holidays,
    });

    const appointment = await this.prisma.$transaction(async (tx) => {
      await this.acquireSlotLock(tx, preliminary.start);
      const bookedRanges = await this.getBookedRangesForDay(
        tx,
        preliminary.localDate,
      );
      validateBookableSlot({
        requestedDate,
        modality: dto.modality,
        config,
        bookedRanges,
        now: new Date(),
        holidays,
      });

      const rutHash = this.crypto.hash(dto.rut);
      let patient = await tx.patient.findUnique({
        where: { rutHash },
        include: { user: true },
      });

      if (!patient) {
        if (!dto.newPatient) {
          throw new AppointmentValidationError(
            'El paciente no está registrado. Debes completar tus datos para agendar',
          );
        }

        const email = dto.newPatient.email;
        let user = await tx.user.findUnique({ where: { email } });
        if (!user) {
          user = await tx.user.create({
            data: {
              authId: randomUUID(),
              email,
              role: 'PATIENT',
            },
          });
        }

        patient = await tx.patient.create({
          data: {
            userId: user.id,
            firstName: dto.newPatient.firstName,
            lastName: dto.newPatient.lastName,
            rutEncrypted: this.crypto.encrypt(dto.rut),
            rutHash,
            phoneEncrypted: this.crypto.encrypt(dto.newPatient.phone),
            dobEncrypted: this.crypto.encrypt(dto.newPatient.dob),
          },
          include: { user: true },
        });
      }

      const notesEncrypted = dto.reason
        ? this.crypto.encrypt(`Motivo de consulta: ${dto.reason}`)
        : null;

      try {
        return {
          appointment: await tx.appointment.create({
            data: {
              patientId: patient.id,
              date: requestedDate,
              durationMins: config.sessionDurationMinutes,
              modality: dto.modality,
              status: ApptStatus.BOOKED,
              notesEncrypted,
            },
          }),
          patientEmail: patient.user.email,
        };
      } catch (error: unknown) {
        this.mapAppointmentWriteError(error);
        throw error;
      }
    });

    // Confirmation email dispatch is implemented in story 2.3.
    this.logger.log(
      `[EMAIL] Confirmation pending for ${appointment.patientEmail} for appointment on ${dto.date}`,
      null,
      trx_trace_id,
      null,
    );

    return this.withLocalDate(appointment.appointment);
  }

  private resolveAvailabilityRange(query: AvailabilityQuery): {
    from: string;
    to: string;
  } {
    const { date, from, to } = query;
    if (date) {
      this.validateDateParam(date);
      return { from: date, to: date };
    }
    if (!from || !to) {
      throw new AppointmentValidationError(
        'Debes indicar una fecha o un rango con from y to',
      );
    }
    this.validateDateParam(from);
    this.validateDateParam(to);
    if (from > to) {
      throw new AppointmentValidationError(
        'La fecha inicial del rango no puede ser posterior a la fecha final',
      );
    }
    if (countDaysInclusive(from, to) > MAX_AVAILABILITY_RANGE_DAYS) {
      throw new AppointmentValidationError(
        `El rango de consulta no puede superar ${MAX_AVAILABILITY_RANGE_DAYS} días`,
      );
    }
    return { from, to };
  }

  private validateDateParam(dateStr: string): void {
    try {
      parseDateOnly(dateStr);
    } catch {
      throw new AppointmentValidationError(
        'La fecha debe tener el formato YYYY-MM-DD y ser válida',
      );
    }
  }

  private async loadAvailabilityConfig(
    trx_trace_id: string | null,
  ): Promise<AvailabilityConfig> {
    const raw = await this.settings.findSetting('availability', trx_trace_id);
    return normalizeAvailabilityConfig(raw);
  }

  private async loadHolidaysForInstant(
    date: Date,
    trx_trace_id: string | null,
  ): Promise<Map<string, HolidayEntry>> {
    if (Number.isNaN(date.getTime())) {
      return new Map<string, HolidayEntry>();
    }
    const { dateStr } = getLocalDateAndHour(date, CLINIC_TIMEZONE);
    return this.holidays.getHolidaysBetween(dateStr, dateStr, trx_trace_id);
  }

  private async acquireSlotLock(
    tx: Prisma.TransactionClient,
    start: Date,
  ): Promise<void> {
    const lockKey = `appointment-slot:${start.toISOString()}`;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))::text AS locked`;
  }

  private async getBookedRangesForDay(
    tx: Prisma.TransactionClient,
    localDate: string,
    excludeAppointmentId?: string,
  ): Promise<BookedRange[]> {
    const dayStart = startOfLocalDayUtc(localDate);
    const dayEnd = endOfLocalDayUtc(localDate);
    const appointments = await tx.appointment.findMany({
      where: {
        date: { gte: dayStart, lte: dayEnd },
        status: { in: [ApptStatus.BOOKED, ApptStatus.RESCHEDULED] },
        ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
      },
      select: { date: true, durationMins: true },
    });

    return appointments.map((appointment) => ({
      start: appointment.date,
      end: new Date(
        appointment.date.getTime() + appointment.durationMins * 60 * 1000,
      ),
    }));
  }

  private withLocalDate(appointment: Appointment): BookedAppointment {
    return {
      ...appointment,
      ...describeAppointmentLocalDate(appointment.date),
      timezone: CLINIC_TIMEZONE,
    };
  }

  private describeStatus(status: ApptStatus): string {
    switch (status) {
      case ApptStatus.BOOKED:
        return 'Agendada';
      case ApptStatus.CANCELLED:
        return 'Cancelada';
      case ApptStatus.RESCHEDULED:
        return 'Reprogramada';
      case ApptStatus.COMPLETED:
        return 'Completada';
      default:
        return status;
    }
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private mapAppointmentWriteError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new SlotUnavailableError(
        'El horario seleccionado ya está ocupado. Por favor elige otro horario',
      );
    }
    throw error;
  }
}

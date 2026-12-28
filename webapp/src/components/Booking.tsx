import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  checkRut,
  getAvailability,
  publicBook,
} from '../api/appointments';
import type {
  AvailabilitySlot,
  BookedAppointmentResponse,
  DayAvailability,
  Modality,
  NewPatientPayload,
  PublicBookPayload,
  SlotStatus,
} from '../api/appointments';
import {
  buildMonthGrid,
  formatLongDate,
  formatMonthTitle,
  getCurrentMonthInChile,
  getTodayInChile,
  monthBounds,
  shiftMonth,
} from '../lib/date';
import type { MonthCursor } from '../lib/date';

const EMPTY_NEW_PATIENT: NewPatientPayload = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  dob: '',
};

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const SLOT_STATUS_LABELS: Record<SlotStatus, string> = {
  AVAILABLE: 'Disponible',
  OCCUPIED: 'Ocupado',
  INSUFFICIENT_NOTICE: 'Menos de 24 h',
  PAST: 'Horario pasado',
};

const MODALITY_LABELS: Record<Modality, string> = {
  ONLINE: 'Online',
  PRESENCIAL: 'Presencial',
};

function describeModality(modality: Modality): string {
  return modality === 'ONLINE'
    ? 'Sesión online (videollamada)'
    : 'Sesión presencial';
}

function ModalityBadge({ modality }: { modality: Modality }) {
  const isOnline = modality === 'ONLINE';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-caption ${
        isOnline
          ? 'bg-secondary-container text-on-secondary-container'
          : 'bg-primary-fixed text-on-primary-fixed-variant'
      }`}
    >
      <span className="material-symbols-outlined text-[14px]">
        {isOnline ? 'videocam' : 'location_on'}
      </span>
      {MODALITY_LABELS[modality]}
    </span>
  );
}

function getDaySummary(
  day: DayAvailability | undefined,
  isPast: boolean,
): { label: string; selectable: boolean; tone: string } {
  if (!day) {
    return {
      label: '',
      selectable: false,
      tone: 'border-transparent text-on-surface-variant/40',
    };
  }
  if (isPast) {
    return {
      label: '',
      selectable: false,
      tone: 'border-transparent text-on-surface-variant/40',
    };
  }
  if (!day.enabled) {
    return {
      label:
        day.reason === 'HOLIDAY'
          ? 'Feriado'
          : day.reason === 'EXCLUDED_DATE'
            ? 'Sin atención'
            : 'No hábil',
      selectable: false,
      tone: 'border-transparent text-on-surface-variant/50',
    };
  }
  const hasAvailable = day.slots.some((slot) => slot.available);
  const hasOccupied = day.slots.some((slot) => slot.status === 'OCCUPIED');
  if (hasAvailable) {
    return {
      label: 'Con cupos',
      selectable: true,
      tone: 'border-primary/30 text-on-surface hover:border-primary hover:bg-primary-fixed/30',
    };
  }
  return {
    label: hasOccupied ? 'Sin cupos' : 'Sin cupos',
    selectable: true,
    tone: 'border-outline-variant/30 text-on-surface-variant/70 hover:border-outline-variant',
  };
}

export default function Booking() {
  const queryClient = useQueryClient();
  const today = getTodayInChile();
  const [cursor, setCursor] = useState<MonthCursor>(getCurrentMonthInChile);
  const bounds = useMemo(() => monthBounds(cursor), [cursor]);
  const cells = useMemo(() => buildMonthGrid(cursor), [cursor]);

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlot | null>(
    null,
  );
  const [selectedModality, setSelectedModality] =
    useState<Modality | null>(null);
  const [confirmed, setConfirmed] =
    useState<BookedAppointmentResponse | null>(null);
  const [rut, setRut] = useState('');
  const [reason, setReason] = useState('');
  const [rutResult, setRutResult] = useState<{
    rut: string;
    exists: boolean;
  } | null>(null);
  const [newPatient, setNewPatient] =
    useState<NewPatientPayload>(EMPTY_NEW_PATIENT);
  const [formError, setFormError] = useState<string | null>(null);

  const availabilityQuery = useQuery({
    queryKey: ['availability', bounds.from, bounds.to],
    queryFn: ({ signal }) => getAvailability(bounds.from, bounds.to, signal),
  });

  const daysByDate = useMemo(() => {
    const map = new Map<string, DayAvailability>();
    for (const day of availabilityQuery.data?.days ?? []) {
      map.set(day.date, day);
    }
    return map;
  }, [availabilityQuery.data]);

  const selectedDay = selectedDate
    ? daysByDate.get(selectedDate)
    : undefined;

  const rutMutation = useMutation({
    mutationFn: (rutValue: string) => checkRut(rutValue),
    onSuccess: (data, submittedRut) => {
      setRutResult({ rut: submittedRut, exists: data.exists });
    },
    onError: (error: Error) => {
      setFormError(error.message);
    },
  });

  const bookingMutation = useMutation({
    mutationFn: (payload: PublicBookPayload) => publicBook(payload),
    onSuccess: (data) => {
      setConfirmed(data);
      setSelectedSlot(null);
      setSelectedModality(null);
      setRutResult(null);
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['availability'] });
    },
    onError: (error: Error) => {
      setFormError(error.message);
      if (error instanceof ApiError && error.status === 409) {
        setSelectedSlot(null);
        setSelectedModality(null);
        void queryClient.invalidateQueries({ queryKey: ['availability'] });
      }
    },
  });

  const clearSelection = () => {
    setSelectedSlot(null);
    setSelectedModality(null);
    setRutResult(null);
    setFormError(null);
  };

  const handleShiftMonth = (delta: number) => {
    setCursor((current) => shiftMonth(current, delta));
    setSelectedDate(null);
    clearSelection();
  };

  const handleSelectDate = (date: string) => {
    setSelectedDate(date);
    clearSelection();
  };

  const handleSelectSlot = (slot: AvailabilitySlot) => {
    setSelectedSlot(slot);
    setSelectedModality(slot.modalities[0] ?? null);
    setRutResult(null);
    setFormError(null);
  };

  const handleRutChange = (value: string) => {
    setRut(value);
    setRutResult(null);
    setFormError(null);
  };

  const handleVerifyRut = () => {
    const cleanRut = rut.trim();
    if (!cleanRut) {
      setFormError('Ingresa tu RUT para continuar');
      return;
    }
    setFormError(null);
    rutMutation.mutate(cleanRut);
  };

  const updateNewPatient = (field: keyof NewPatientPayload, value: string) => {
    setNewPatient((current) => ({ ...current, [field]: value }));
    setFormError(null);
  };

  const handleConfirmBooking = () => {
    if (!selectedSlot || !selectedModality) {
      setFormError('Selecciona un horario y una modalidad');
      return;
    }
    const cleanRut = rut.trim();
    if (!rutResult || rutResult.rut !== cleanRut) {
      setFormError('Verifica tu RUT antes de confirmar la cita');
      return;
    }
    if (!rutResult.exists) {
      const requiredFields: Array<keyof NewPatientPayload> = [
        'firstName',
        'lastName',
        'email',
        'phone',
        'dob',
      ];
      if (requiredFields.some((field) => !newPatient[field].trim())) {
        setFormError('Completa todos tus datos personales');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newPatient.email.trim())) {
        setFormError('Ingresa un correo electrónico válido');
        return;
      }
    }

    const payload: PublicBookPayload = {
      rut: cleanRut,
      date: selectedSlot.start,
      modality: selectedModality,
      reason: reason.trim() || undefined,
    };
    if (!rutResult.exists) {
      payload.newPatient = {
        firstName: newPatient.firstName.trim(),
        lastName: newPatient.lastName.trim(),
        email: newPatient.email.trim(),
        phone: newPatient.phone.trim(),
        dob: newPatient.dob,
      };
    }
    setFormError(null);
    bookingMutation.mutate(payload);
  };

  const handleReset = () => {
    setConfirmed(null);
    setSelectedDate(null);
    setRut('');
    setReason('');
    setNewPatient(EMPTY_NEW_PATIENT);
    clearSelection();
    rutMutation.reset();
    bookingMutation.reset();
  };

  const isCurrentMonth = useMemo(() => {
    const parsed = today.split('-');
    return (
      cursor.year === Number(parsed[0]) &&
      cursor.monthIndex === Number(parsed[1]) - 1
    );
  }, [cursor, today]);

  const rutMatchesCurrent = rutResult?.rut === rut.trim();

  return (
    <section
      className="w-full max-w-7xl mx-auto px-8 py-stack-lg flex flex-col gap-stack-md"
      id="agendar"
    >
      <div className="flex flex-col items-center text-center gap-4 mb-4">
        <span className="font-label-md text-label-md text-tertiary uppercase tracking-widest">
          Horarios
        </span>
        <h2 className="font-headline-lg text-headline-lg text-on-surface">
          Agenda tu cita
        </h2>
        <p className="font-body-md text-body-md text-on-surface-variant max-w-2xl">
          Elige un día y un horario disponible. Las sesiones duran 45 minutos y
          requieren un mínimo de 24 horas de anticipación.
        </p>
      </div>

      <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-lg p-6 md:p-8 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-8">
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Mes anterior"
              className="w-10 h-10 rounded-full border border-outline-variant/50 flex items-center justify-center text-on-surface-variant hover:bg-surface-container transition-colors disabled:opacity-30"
              disabled={isCurrentMonth}
              onClick={() => handleShiftMonth(-1)}
            >
              <span className="material-symbols-outlined">chevron_left</span>
            </button>
            <h3 className="font-headline-md text-headline-md text-on-surface capitalize text-[20px]">
              {formatMonthTitle(cursor)}
            </h3>
            <button
              type="button"
              aria-label="Mes siguiente"
              className="w-10 h-10 rounded-full border border-outline-variant/50 flex items-center justify-center text-on-surface-variant hover:bg-surface-container transition-colors"
              onClick={() => handleShiftMonth(1)}
            >
              <span className="material-symbols-outlined">chevron_right</span>
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center font-label-md text-label-md text-tertiary">
            {WEEKDAY_HEADERS.map((weekday) => (
              <span key={weekday} className="py-1">
                {weekday}
              </span>
            ))}
          </div>

          {availabilityQuery.isError ? (
            <div
              className="rounded border border-error-container bg-error-container/40 p-4 text-sm text-on-error-container flex flex-col gap-3"
              role="alert"
            >
              <span>
                No fue posible cargar la disponibilidad. Intenta nuevamente.
              </span>
              <button
                type="button"
                className="self-start underline font-label-md text-label-md"
                onClick={() => void availabilityQuery.refetch()}
              >
                Reintentar
              </button>
            </div>
          ) : (
            <div
              className="grid grid-cols-7 gap-1"
              role="grid"
              aria-label="Calendario de disponibilidad"
            >
              {cells.map((cell, index) => {
                if (!cell) {
                  return <div key={`empty-${index}`} className="h-16" />;
                }
                const day = daysByDate.get(cell.date);
                const isPast = cell.date < today;
                const isLoading = availabilityQuery.isLoading;
                const summary = getDaySummary(day, isPast);
                const isSelected = selectedDate === cell.date;
                const selectable = !isLoading && summary.selectable;
                const dayDescription = isLoading
                  ? 'Cargando'
                  : day?.reason === 'HOLIDAY' && day.holidayName
                    ? `Feriado ${day.holidayName}`
                    : summary.label || 'No disponible';

                return (
                  <button
                    key={cell.date}
                    type="button"
                    role="gridcell"
                    aria-pressed={isSelected}
                    aria-label={`${formatLongDate(cell.date)}: ${dayDescription}`}
                    title={
                      day?.reason === 'HOLIDAY' && day.holidayName
                        ? day.holidayName
                        : undefined
                    }
                    disabled={!selectable}
                    onClick={() => handleSelectDate(cell.date)}
                    className={`h-16 rounded border text-center flex flex-col items-center justify-center gap-0.5 transition-colors ${
                      isSelected
                        ? 'bg-primary text-on-primary border-primary'
                        : isLoading
                          ? 'border-outline-variant/20 text-on-surface-variant/30 animate-pulse'
                          : summary.tone
                    } ${!selectable ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <span className="text-sm font-medium">
                      {cell.dayNumber}
                    </span>
                    {!isLoading && summary.label && (
                      <span className="text-[10px] leading-tight px-1 truncate max-w-full">
                        {summary.label}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-caption font-caption text-on-surface-variant pt-2 border-t border-outline-variant/20">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-primary/60" />
              Con cupos
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm border border-outline-variant" />
              Sin cupos
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-surface-container" />
              No disponible
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[14px]">
                videocam
              </span>
              Online
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[14px]">
                location_on
              </span>
              Presencial
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-5 min-h-[280px]">
          {formError && (
            <div
              role="alert"
              className="rounded border border-error-container bg-error-container/50 px-4 py-3 text-sm text-on-error-container"
            >
              {formError}
            </div>
          )}

          {confirmed ? (
            <div className="flex flex-col gap-5">
              <div className="flex items-center gap-3 text-primary">
                <span className="material-symbols-outlined text-[32px]">
                  check_circle
                </span>
                <h3 className="font-headline-md text-headline-md">
                  Cita agendada
                </h3>
              </div>
              <p className="font-body-md text-body-md text-on-surface-variant">
                Tu cita fue reservada correctamente. Recibirás los detalles en
                tu correo electrónico.
              </p>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-surface-container-low rounded p-4 text-sm">
                <div>
                  <dt className="text-tertiary font-label-md">Fecha</dt>
                  <dd className="text-on-surface capitalize">
                    {formatLongDate(confirmed.localDate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-tertiary font-label-md">Hora</dt>
                  <dd className="text-on-surface">
                    {confirmed.localTime} h (hora de Chile)
                  </dd>
                </div>
                <div>
                  <dt className="text-tertiary font-label-md">Duración</dt>
                  <dd className="text-on-surface">
                    {confirmed.durationMins} minutos
                  </dd>
                </div>
                <div>
                  <dt className="text-tertiary font-label-md">Modalidad</dt>
                  <dd className="text-on-surface">
                    {describeModality(confirmed.modality)}
                  </dd>
                </div>
              </dl>
              <p className="text-sm text-on-surface-variant">
                El pago se coordina fuera del sistema.
              </p>
              <button
                type="button"
                className="self-start bg-primary text-on-primary font-label-md text-label-md px-6 py-3 rounded hover:opacity-90 transition-opacity"
                onClick={handleReset}
              >
                Agendar otra cita
              </button>
            </div>
          ) : selectedSlot && selectedDay ? (
            <div className="flex flex-col gap-5">
              <div>
                <h3 className="font-headline-md text-headline-md text-on-surface">
                  Confirma tu cita
                </h3>
                <p className="text-sm text-on-surface-variant capitalize mt-1">
                  {formatLongDate(selectedDate ?? selectedDay.date)} ·{' '}
                  {selectedSlot.localTime} h ·{' '}
                  {selectedSlot.durationMinutes} minutos
                </p>
              </div>

              <fieldset className="flex flex-col gap-2">
                <legend className="font-label-md text-label-md text-tertiary mb-1">
                  Modalidad
                </legend>
                <div className="flex flex-wrap gap-2">
                  {selectedSlot.modalities.map((modality) => (
                    <button
                      key={modality}
                      type="button"
                      aria-pressed={selectedModality === modality}
                      onClick={() => {
                        setSelectedModality(modality);
                        setFormError(null);
                      }}
                      className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition-colors ${
                        selectedModality === modality
                          ? 'border-primary bg-primary text-on-primary'
                          : 'border-outline-variant/60 text-on-surface hover:border-primary'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        {modality === 'ONLINE' ? 'videocam' : 'location_on'}
                      </span>
                      {describeModality(modality)}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="flex flex-col gap-2">
                <label
                  className="font-label-md text-label-md text-tertiary"
                  htmlFor="booking-rut"
                >
                  RUT
                </label>
                <div className="flex gap-2">
                  <input
                    id="booking-rut"
                    className="flex-1 bg-transparent border border-outline-variant/60 rounded px-3 py-2 font-body-md text-on-surface focus:outline-none focus:border-primary"
                    type="text"
                    placeholder="12.345.678-9"
                    value={rut}
                    onChange={(event) => handleRutChange(event.target.value)}
                  />
                  <button
                    type="button"
                    className="border border-primary text-primary font-label-md text-label-md px-4 py-2 rounded hover:bg-primary-fixed/40 transition-colors disabled:opacity-50"
                    disabled={rutMutation.isPending}
                    onClick={handleVerifyRut}
                  >
                    {rutMutation.isPending ? 'Verificando…' : 'Verificar RUT'}
                  </button>
                </div>
              </div>

              {rutMatchesCurrent && rutResult && (
                <div className="text-sm">
                  {rutResult.exists ? (
                    <p className="text-on-surface-variant bg-surface-container-low rounded px-3 py-2">
                      Encontramos tu ficha de paciente. Puedes confirmar tu cita.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-3">
                      <p className="text-on-surface-variant">
                        No encontramos tu RUT. Completa estos datos para crear
                        tu ficha:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="flex flex-col gap-1">
                          <label
                            className="font-caption text-caption text-tertiary"
                            htmlFor="patient-first-name"
                          >
                            Nombre
                          </label>
                          <input
                            id="patient-first-name"
                            className="bg-transparent border border-outline-variant/60 rounded px-3 py-2 text-sm"
                            type="text"
                            value={newPatient.firstName}
                            onChange={(event) =>
                              updateNewPatient('firstName', event.target.value)
                            }
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label
                            className="font-caption text-caption text-tertiary"
                            htmlFor="patient-last-name"
                          >
                            Apellido
                          </label>
                          <input
                            id="patient-last-name"
                            className="bg-transparent border border-outline-variant/60 rounded px-3 py-2 text-sm"
                            type="text"
                            value={newPatient.lastName}
                            onChange={(event) =>
                              updateNewPatient('lastName', event.target.value)
                            }
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label
                            className="font-caption text-caption text-tertiary"
                            htmlFor="patient-email"
                          >
                            Correo electrónico
                          </label>
                          <input
                            id="patient-email"
                            className="bg-transparent border border-outline-variant/60 rounded px-3 py-2 text-sm"
                            type="email"
                            value={newPatient.email}
                            onChange={(event) =>
                              updateNewPatient('email', event.target.value)
                            }
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label
                            className="font-caption text-caption text-tertiary"
                            htmlFor="patient-phone"
                          >
                            Teléfono
                          </label>
                          <input
                            id="patient-phone"
                            className="bg-transparent border border-outline-variant/60 rounded px-3 py-2 text-sm"
                            type="tel"
                            value={newPatient.phone}
                            onChange={(event) =>
                              updateNewPatient('phone', event.target.value)
                            }
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label
                            className="font-caption text-caption text-tertiary"
                            htmlFor="patient-dob"
                          >
                            Fecha de nacimiento
                          </label>
                          <input
                            id="patient-dob"
                            className="bg-transparent border border-outline-variant/60 rounded px-3 py-2 text-sm"
                            type="date"
                            value={newPatient.dob}
                            onChange={(event) =>
                              updateNewPatient('dob', event.target.value)
                            }
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-2">
                <label
                  className="font-label-md text-label-md text-tertiary"
                  htmlFor="booking-reason"
                >
                  Motivo de consulta (opcional)
                </label>
                <textarea
                  id="booking-reason"
                  className="bg-transparent border border-outline-variant/60 rounded px-3 py-2 text-sm resize-none"
                  rows={2}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </div>

              <p className="text-caption text-caption text-on-surface-variant">
                El pago se coordina fuera del sistema. Al confirmar aceptas
                reservar tu hora con un mínimo de 24 horas de anticipación.
              </p>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className="bg-primary text-on-primary font-label-md text-label-md px-6 py-3 rounded hover:opacity-90 transition-opacity disabled:opacity-50"
                  disabled={bookingMutation.isPending}
                  onClick={handleConfirmBooking}
                >
                  {bookingMutation.isPending
                    ? 'Confirmando…'
                    : 'Confirmar cita'}
                </button>
                <button
                  type="button"
                  className="border border-outline-variant/60 text-on-surface font-label-md text-label-md px-5 py-3 rounded hover:bg-surface-container transition-colors"
                  onClick={clearSelection}
                >
                  Elegir otro horario
                </button>
              </div>
            </div>
          ) : selectedDate && selectedDay ? (
            <div className="flex flex-col gap-4">
              <div>
                <h3 className="font-headline-md text-headline-md text-on-surface capitalize">
                  {formatLongDate(selectedDay.date)}
                </h3>
                <p className="text-sm text-on-surface-variant mt-1">
                  Selecciona un horario disponible
                </p>
              </div>

              {!selectedDay.enabled ? (
                <p className="text-sm text-on-surface-variant rounded bg-surface-container-low px-4 py-3">
                  {selectedDay.reason === 'HOLIDAY'
                    ? `No hay atención disponible este día por feriado${
                        selectedDay.holidayName
                          ? ` (${selectedDay.holidayName})`
                          : ''
                      }.`
                    : 'No hay atención disponible en este día.'}
                </p>
              ) : selectedDay.slots.length === 0 ? (
                <p className="text-sm text-on-surface-variant rounded bg-surface-container-low px-4 py-3">
                  No hay horarios configurados para este día.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {selectedDay.slots.map((slot) => (
                    <button
                      key={slot.start}
                      type="button"
                      disabled={!slot.available}
                      aria-label={`${slot.localTime}: ${
                        SLOT_STATUS_LABELS[slot.status]
                      }`}
                      onClick={() => handleSelectSlot(slot)}
                      className={`rounded border px-3 py-3 text-left transition-colors ${
                        slot.available
                          ? 'border-primary/30 hover:border-primary hover:bg-primary-fixed/20 cursor-pointer'
                          : 'border-outline-variant/30 bg-surface-container-low/60 text-on-surface-variant/60 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-label-md text-label-md">
                          {slot.localTime} h
                        </span>
                        <span className="text-caption font-caption">
                          {slot.available
                            ? `${slot.durationMinutes} min`
                            : SLOT_STATUS_LABELS[slot.status]}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1 mt-2">
                        {slot.modalities.map((modality) => (
                          <ModalityBadge key={modality} modality={modality} />
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center text-center gap-3 h-full text-on-surface-variant py-8">
              <span className="material-symbols-outlined text-[36px] text-primary/70">
                calendar_month
              </span>
              <h3 className="font-headline-md text-headline-md text-on-surface text-[20px]">
                Selecciona un día
              </h3>
              <p className="font-body-md text-body-md max-w-sm">
                Elige una fecha con cupos en el calendario para ver los
                horarios disponibles y sus modalidades.
              </p>
            </div>
          )}
        </div>
      </div>

      <p className="text-caption text-caption text-on-surface-variant text-center">
        Horarios mostrados en hora de Chile · Sesiones de 45 minutos ·
        Anticipación mínima de 24 horas · Pago fuera del sistema
      </p>
    </section>
  );
}

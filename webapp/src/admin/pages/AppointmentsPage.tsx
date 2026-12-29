import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_AVAILABILITY_CONFIG,
  getAdminAppointments,
  getAvailabilityConfig,
  updateAdminAppointment,
} from '../../api/admin';
import type {
  AdminAppointment,
  AdminUpdateAppointmentPayload,
  AppointmentStatus,
} from '../../api/admin';
import type { Modality } from '../../api/appointments';
import { chileDateTimeToIso, formatIsoInChile } from '../../lib/chile-time';
import { getCurrentTimestampMs } from '../../lib/date';
import {
  APPOINTMENT_STATUS_LABELS,
  formatCLPDate,
  getAppointmentStatusTone,
  MODALITY_LABELS,
} from '../admin-labels';
import {
  Card,
  ErrorState,
  FieldLabel,
  LoadingState,
  Notice,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  StatusBadge,
} from '../components/AdminUi';

type Filter = 'ALL' | 'UPCOMING' | 'PAST' | 'CANCELLED';

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'ALL', label: 'Todas' },
  { value: 'UPCOMING', label: 'Próximas' },
  { value: 'PAST', label: 'Pasadas' },
  { value: 'CANCELLED', label: 'Canceladas' },
];

const STATUS_OPTIONS: AppointmentStatus[] = [
  'BOOKED',
  'RESCHEDULED',
  'COMPLETED',
  'CANCELLED',
];

interface EditFormState {
  status: AppointmentStatus;
  date: string;
  hour: number;
  modality: Modality;
  privateNotes: string;
  reason: string;
}

const INPUT_CLASS =
  'bg-transparent border border-outline-variant/60 rounded px-3 py-2 font-body-md text-sm text-on-surface focus:outline-none focus:border-primary';

export default function AppointmentsPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [editing, setEditing] = useState<AdminAppointment | null>(null);
  const [form, setForm] = useState<EditFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const appointmentsQuery = useQuery({
    queryKey: ['admin-appointments'],
    queryFn: ({ signal }) => getAdminAppointments(signal),
  });
  const availabilityQuery = useQuery({
    queryKey: ['admin-availability'],
    queryFn: ({ signal }) => getAvailabilityConfig(signal),
  });
  const availability = availabilityQuery.data ?? DEFAULT_AVAILABILITY_CONFIG;

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: AdminUpdateAppointmentPayload;
    }) => updateAdminAppointment(id, payload),
    onSuccess: () => {
      setEditing(null);
      setForm(null);
      setFormError(null);
      setSuccessMessage(
        'La cita fue actualizada. Si cambió el horario o el estado, se notificó al paciente por correo.',
      );
      void queryClient.invalidateQueries({ queryKey: ['admin-appointments'] });
    },
    onError: (error: Error) => {
      setFormError(error.message);
    },
  });

  const filteredAppointments = useMemo(() => {
    const now = getCurrentTimestampMs();
    const list = (appointmentsQuery.data ?? []).filter((appointment) => {
      if (filter === 'UPCOMING') {
        return (
          (appointment.status === 'BOOKED' ||
            appointment.status === 'RESCHEDULED') &&
          new Date(appointment.date).getTime() >= now
        );
      }
      if (filter === 'PAST') {
        return new Date(appointment.date).getTime() < now;
      }
      if (filter === 'CANCELLED') {
        return appointment.status === 'CANCELLED';
      }
      return true;
    });
    return [...list].sort((first, second) => {
      const comparison = first.date.localeCompare(second.date);
      return filter === 'UPCOMING' ? comparison : -comparison;
    });
  }, [appointmentsQuery.data, filter]);

  const openEditor = (
    appointment: AdminAppointment,
    forcedStatus?: AppointmentStatus,
  ) => {
    const local = formatIsoInChile(appointment.date);
    const hour = Number(local.time.split(':')[0]);
    setEditing(appointment);
    setForm({
      status: forcedStatus ?? appointment.status,
      date: local.date,
      hour,
      modality: appointment.modality,
      privateNotes: appointment.notesDecrypted ?? '',
      reason: '',
    });
    setFormError(null);
    setSuccessMessage(null);
  };

  const closeEditor = () => {
    setEditing(null);
    setForm(null);
    setFormError(null);
  };

  const hourOptions = useMemo(() => {
    const hours = new Set(availability.blocks.map((block) => block.hour));
    if (form) {
      hours.add(form.hour);
    }
    return Array.from(hours).sort((first, second) => first - second);
  }, [availability.blocks, form]);

  const modalityOptions = useMemo<Modality[]>(() => {
    if (!form) {
      return ['ONLINE', 'PRESENCIAL'];
    }
    const block = availability.blocks.find(
      (item) => item.hour === form.hour,
    );
    if (block && block.modalities.length > 0) {
      return block.modalities;
    }
    return ['ONLINE', 'PRESENCIAL'];
  }, [availability.blocks, form]);

  const handleHourChange = (hour: number) => {
    if (!form) {
      return;
    }
    const block = availability.blocks.find((item) => item.hour === hour);
    const options = block?.modalities ?? ['ONLINE', 'PRESENCIAL'];
    setForm({
      ...form,
      hour,
      modality: options.includes(form.modality)
        ? form.modality
        : (options[0] ?? 'ONLINE'),
    });
    setFormError(null);
  };

  const handleSave = () => {
    if (!editing || !form) {
      return;
    }
    const nextIso = chileDateTimeToIso(form.date, form.hour);
    const dateChanged =
      new Date(nextIso).getTime() !== new Date(editing.date).getTime();
    const statusChanged = form.status !== editing.status;
    const modalityChanged = form.modality !== editing.modality;
    const notesChanged = form.privateNotes !== (editing.notesDecrypted ?? '');
    const requiresReason = dateChanged || statusChanged || modalityChanged;

    if (!dateChanged && !statusChanged && !modalityChanged && !notesChanged) {
      setFormError('No hay cambios para guardar');
      return;
    }
    if (requiresReason && !form.reason.trim()) {
      setFormError(
        'Indica el motivo del cambio para notificar al paciente por correo',
      );
      return;
    }

    const payload: AdminUpdateAppointmentPayload = {};
    if (dateChanged) {
      payload.date = nextIso;
    }
    if (statusChanged) {
      payload.status = form.status;
    }
    if (modalityChanged) {
      payload.modality = form.modality;
    }
    if (notesChanged) {
      payload.privateNotes = form.privateNotes;
    }
    if (requiresReason) {
      payload.reason = form.reason.trim();
    }

    updateMutation.mutate({ id: editing.id, payload });
  };

  if (appointmentsQuery.isLoading) {
    return <LoadingState label="Cargando citas…" />;
  }
  if (appointmentsQuery.isError) {
    return (
      <ErrorState
        message="No fue posible cargar las citas."
        onRetry={() => void appointmentsQuery.refetch()}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Citas"
        description="Revisa todas las citas pasadas y futuras. Al reprogramar, editar o cancelar se envía una notificación al paciente."
      />

      {successMessage && <Notice tone="success">{successMessage}</Notice>}

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setFilter(option.value)}
            className={`rounded-full border px-4 py-2 text-sm transition-colors ${
              filter === option.value
                ? 'border-primary bg-primary text-on-primary'
                : 'border-outline-variant/60 text-on-surface-variant hover:border-primary'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <Card className="p-0 overflow-hidden">
        {filteredAppointments.length === 0 ? (
          <p className="text-sm text-on-surface-variant px-6 py-10 text-center">
            No hay citas para este filtro.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-container-low">
                <tr className="text-tertiary font-label-md text-label-md">
                  <th className="px-4 py-3">Paciente</th>
                  <th className="px-4 py-3">Fecha y hora</th>
                  <th className="px-4 py-3">Modalidad</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filteredAppointments.map((appointment) => (
                  <tr
                    key={appointment.id}
                    className="border-t border-outline-variant/20"
                  >
                    <td className="px-4 py-3 text-on-surface">
                      {appointment.patient.firstName}{' '}
                      {appointment.patient.lastName}
                    </td>
                    <td className="px-4 py-3 text-on-surface-variant capitalize">
                      {formatCLPDate(appointment.localDate)} ·{' '}
                      {appointment.localTime} h
                    </td>
                    <td className="px-4 py-3 text-on-surface-variant">
                      {MODALITY_LABELS[appointment.modality]}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        label={APPOINTMENT_STATUS_LABELS[appointment.status]}
                        tone={getAppointmentStatusTone(appointment.status)}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <SecondaryButton
                          className="!px-3 !py-1.5"
                          onClick={() => openEditor(appointment)}
                        >
                          Editar
                        </SecondaryButton>
                        {(appointment.status === 'BOOKED' ||
                          appointment.status === 'RESCHEDULED') && (
                          <button
                            type="button"
                            className="border border-error/40 text-error font-label-md text-label-md px-3 py-1.5 rounded hover:bg-error-container/40 transition-colors"
                            onClick={() =>
                              openEditor(appointment, 'CANCELLED')
                            }
                          >
                            Cancelar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editing && form && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="appointment-dialog-title"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-surface-container-lowest rounded-lg border border-outline-variant/30 p-6 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="appointment-dialog-title"
                  className="font-headline-md text-headline-md text-on-surface"
                >
                  Editar cita
                </h2>
                <p className="text-sm text-on-surface-variant">
                  {editing.patient.firstName} {editing.patient.lastName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                className="text-on-surface-variant hover:text-on-surface"
                onClick={closeEditor}
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {formError && <Notice tone="error">{formError}</Notice>}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <FieldLabel htmlFor="appointment-status">Estado</FieldLabel>
                <select
                  id="appointment-status"
                  className={INPUT_CLASS}
                  value={form.status}
                  onChange={(event) => {
                    setForm({
                      ...form,
                      status: event.target.value as AppointmentStatus,
                    });
                    setFormError(null);
                  }}
                >
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {APPOINTMENT_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <FieldLabel htmlFor="appointment-modality">
                  Modalidad
                </FieldLabel>
                <select
                  id="appointment-modality"
                  className={INPUT_CLASS}
                  value={form.modality}
                  onChange={(event) => {
                    setForm({
                      ...form,
                      modality: event.target.value as Modality,
                    });
                    setFormError(null);
                  }}
                >
                  {modalityOptions.map((modality) => (
                    <option key={modality} value={modality}>
                      {MODALITY_LABELS[modality]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <FieldLabel htmlFor="appointment-date">Fecha</FieldLabel>
                <input
                  id="appointment-date"
                  type="date"
                  className={INPUT_CLASS}
                  value={form.date}
                  onChange={(event) => {
                    setForm({ ...form, date: event.target.value });
                    setFormError(null);
                  }}
                />
              </div>
              <div className="flex flex-col gap-1">
                <FieldLabel htmlFor="appointment-hour">Hora</FieldLabel>
                <select
                  id="appointment-hour"
                  className={INPUT_CLASS}
                  value={form.hour}
                  onChange={(event) =>
                    handleHourChange(Number(event.target.value))
                  }
                >
                  {hourOptions.map((hour) => (
                    <option key={hour} value={hour}>
                      {hour.toString().padStart(2, '0')}:00 h
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <p className="text-caption text-caption text-on-surface-variant">
              Horarios en hora de Chile. Las sesiones duran 45 minutos y los
              cambios de horario se validan contra la disponibilidad y los
              feriados.
            </p>

            <div className="flex flex-col gap-1">
              <FieldLabel htmlFor="appointment-reason">
                Motivo del cambio
              </FieldLabel>
              <input
                id="appointment-reason"
                type="text"
                className={INPUT_CLASS}
                placeholder="Por ejemplo: reprogramación solicitada por la paciente"
                value={form.reason}
                onChange={(event) => {
                  setForm({ ...form, reason: event.target.value });
                  setFormError(null);
                }}
              />
              <span className="text-caption text-caption text-on-surface-variant">
                Obligatorio si cambias fecha, hora, modalidad o estado. Se
                incluye en el correo enviado al paciente.
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <FieldLabel htmlFor="appointment-notes">
                Notas privadas de la cita
              </FieldLabel>
              <textarea
                id="appointment-notes"
                rows={3}
                className={`${INPUT_CLASS} resize-none`}
                placeholder="Solo visible para administración"
                value={form.privateNotes}
                onChange={(event) => {
                  setForm({ ...form, privateNotes: event.target.value });
                  setFormError(null);
                }}
              />
            </div>

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <SecondaryButton onClick={closeEditor}>
                Cancelar
              </SecondaryButton>
              <PrimaryButton
                onClick={handleSave}
                disabled={updateMutation.isPending}
              >
                {updateMutation.isPending ? 'Guardando…' : 'Guardar cambios'}
              </PrimaryButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

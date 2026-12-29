import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  getAdminAppointments,
  getAdminPatients,
  listHolidays,
} from '../../api/admin';
import { getCurrentTimestampMs, getTodayInChile } from '../../lib/date';
import {
  APPOINTMENT_STATUS_LABELS,
  formatCLPDate,
  getAppointmentStatusTone,
  MODALITY_LABELS,
} from '../admin-labels';
import {
  Card,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../components/AdminUi';

function MetricCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: string;
  label: string;
  value: number | string;
  hint?: string;
}) {
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="font-label-md text-label-md text-tertiary uppercase tracking-wide">
          {label}
        </span>
        <span className="material-symbols-outlined text-primary">{icon}</span>
      </div>
      <span className="font-headline-lg text-headline-lg text-on-surface">
        {value}
      </span>
      {hint && <span className="text-caption text-on-surface-variant">{hint}</span>}
    </Card>
  );
}

export default function DashboardPage() {
  const currentYear = Number(getTodayInChile().slice(0, 4));
  const appointmentsQuery = useQuery({
    queryKey: ['admin-appointments'],
    queryFn: ({ signal }) => getAdminAppointments(signal),
  });
  const patientsQuery = useQuery({
    queryKey: ['admin-patients'],
    queryFn: ({ signal }) => getAdminPatients(signal),
  });
  const holidaysQuery = useQuery({
    queryKey: ['admin-holidays', currentYear],
    queryFn: ({ signal }) => listHolidays(currentYear, signal),
  });

  const appointments = useMemo(
    () => appointmentsQuery.data ?? [],
    [appointmentsQuery.data],
  );
  const patients = useMemo(
    () => patientsQuery.data ?? [],
    [patientsQuery.data],
  );
  const metrics = useMemo(() => {
    const now = getCurrentTimestampMs();
    const isUpcoming = (date: string) => new Date(date).getTime() >= now;
    const upcoming = appointments.filter(
      (appointment) =>
        (appointment.status === 'BOOKED' ||
          appointment.status === 'RESCHEDULED') &&
        isUpcoming(appointment.date),
    );
    return {
      totalAppointments: appointments.length,
      upcomingCount: upcoming.length,
      cancelledCount: appointments.filter(
        (appointment) => appointment.status === 'CANCELLED',
      ).length,
      activePatients: patients.filter((patient) => patient.status === 'ACTIVE')
        .length,
      totalPatients: patients.length,
      upcoming: [...upcoming]
        .sort((first, second) => first.date.localeCompare(second.date))
        .slice(0, 5),
    };
  }, [appointments, patients]);

  const isLoading =
    appointmentsQuery.isLoading ||
    patientsQuery.isLoading ||
    holidaysQuery.isLoading;
  const error =
    appointmentsQuery.error ?? patientsQuery.error ?? holidaysQuery.error;

  if (isLoading) {
    return <LoadingState label="Cargando métricas del panel…" />;
  }
  if (error) {
    return (
      <ErrorState
        message="No fue posible cargar las métricas del panel."
        onRetry={() => {
          void appointmentsQuery.refetch();
          void patientsQuery.refetch();
          void holidaysQuery.refetch();
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Resumen"
        description="Estado general de las citas, pacientes y feriados configurados."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <MetricCard
          icon="calendar_month"
          label="Citas totales"
          value={metrics.totalAppointments}
        />
        <MetricCard
          icon="event_upcoming"
          label="Próximas citas"
          value={metrics.upcomingCount}
          hint="Agendadas o reprogramadas"
        />
        <MetricCard
          icon="event_busy"
          label="Canceladas"
          value={metrics.cancelledCount}
        />
        <MetricCard
          icon="group"
          label="Pacientes activos"
          value={metrics.activePatients}
          hint={`${metrics.totalPatients} pacientes en total`}
        />
        <MetricCard
          icon="celebration"
          label={`Feriados ${currentYear}`}
          value={holidaysQuery.data?.length ?? 0}
          hint="Incluye feriados y cierres"
        />
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-headline-md text-headline-md text-on-surface">
              Próximas citas
            </h2>
            <p className="text-sm text-on-surface-variant">
              Las siguientes cinco citas vigentes.
            </p>
          </div>
          <Link
            to="/admin/citas"
            className="text-primary font-label-md text-label-md hover:underline"
          >
            Ver todas las citas
          </Link>
        </div>

        {metrics.upcoming.length === 0 ? (
          <p className="text-sm text-on-surface-variant rounded bg-surface-container-low px-4 py-6 text-center">
            No hay próximas citas agendadas.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-outline-variant/30 text-tertiary font-label-md text-label-md">
                  <th className="py-2 pr-4">Paciente</th>
                  <th className="py-2 pr-4">Fecha y hora</th>
                  <th className="py-2 pr-4">Modalidad</th>
                  <th className="py-2">Estado</th>
                </tr>
              </thead>
              <tbody>
                {metrics.upcoming.map((appointment) => (
                  <tr
                    key={appointment.id}
                    className="border-b border-outline-variant/20 last:border-0"
                  >
                    <td className="py-3 pr-4 text-on-surface">
                      {appointment.patient.firstName}{' '}
                      {appointment.patient.lastName}
                    </td>
                    <td className="py-3 pr-4 text-on-surface-variant capitalize">
                      {formatCLPDate(appointment.localDate)} ·{' '}
                      {appointment.localTime} h
                    </td>
                    <td className="py-3 pr-4 text-on-surface-variant">
                      {MODALITY_LABELS[appointment.modality]}
                    </td>
                    <td className="py-3">
                      <StatusBadge
                        label={APPOINTMENT_STATUS_LABELS[appointment.status]}
                        tone={getAppointmentStatusTone(appointment.status)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

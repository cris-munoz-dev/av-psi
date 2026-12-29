export const WEEKDAY_OPTIONS = [
  { value: 1, label: 'Lunes' },
  { value: 2, label: 'Martes' },
  { value: 3, label: 'Miércoles' },
  { value: 4, label: 'Jueves' },
  { value: 5, label: 'Viernes' },
  { value: 6, label: 'Sábado' },
  { value: 7, label: 'Domingo' },
];

export const MODALITY_LABELS = {
  ONLINE: 'Online',
  PRESENCIAL: 'Presencial',
} as const;

export const APPOINTMENT_STATUS_LABELS = {
  BOOKED: 'Agendada',
  CANCELLED: 'Cancelada',
  RESCHEDULED: 'Reprogramada',
  COMPLETED: 'Completada',
} as const;

export const HOLIDAY_TYPE_LABELS = {
  NATIONAL: 'Nacional',
  REGIONAL: 'Regional',
  CLINIC_CLOSURE: 'Cierre interno',
} as const;

export const HOLIDAY_SOURCE_LABELS = {
  CALCULATED: 'Calculado',
  SYNCED: 'Sincronizado',
  MANUAL: 'Manual',
} as const;

export function getAppointmentStatusTone(
  status: 'BOOKED' | 'CANCELLED' | 'RESCHEDULED' | 'COMPLETED',
): 'neutral' | 'primary' | 'success' | 'warning' | 'error' {
  switch (status) {
    case 'BOOKED':
      return 'success';
    case 'RESCHEDULED':
      return 'primary';
    case 'COMPLETED':
      return 'neutral';
    case 'CANCELLED':
      return 'error';
  }
}

export function formatCLPDate(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Intl.DateTimeFormat('es-CL', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

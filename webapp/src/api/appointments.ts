export type Modality = 'ONLINE' | 'PRESENCIAL';

export type SlotStatus =
  | 'AVAILABLE'
  | 'OCCUPIED'
  | 'INSUFFICIENT_NOTICE'
  | 'PAST';

export interface AvailabilitySlot {
  start: string;
  end: string;
  localTime: string;
  durationMinutes: number;
  available: boolean;
  status: SlotStatus;
  modalities: Modality[];
}

export interface DayAvailability {
  date: string;
  weekday: number;
  enabled: boolean;
  reason?: 'NOT_BUSINESS_DAY' | 'EXCLUDED_DATE' | 'HOLIDAY';
  holidayName?: string;
  slots: AvailabilitySlot[];
}

export interface CalendarAvailability {
  timezone: string;
  durationMinutes: number;
  from: string;
  to: string;
  days: DayAvailability[];
}

export interface CheckRutResponse {
  exists: boolean;
}

export interface NewPatientPayload {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  dob: string;
}

export interface PublicBookPayload {
  rut: string;
  date: string;
  modality: Modality;
  reason?: string;
  newPatient?: NewPatientPayload;
}

export interface BookedAppointmentResponse {
  id: string;
  date: string;
  durationMins: number;
  modality: Modality;
  status: string;
  localDate: string;
  localTime: string;
  timezone: string;
}

import { apiRequest } from './client';

export { ApiError } from './client';

export function getAvailability(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<CalendarAvailability> {
  const params = new URLSearchParams({ from, to });
  return apiRequest<CalendarAvailability>(
    `/appointments/available?${params.toString()}`,
    undefined,
    signal,
  );
}

export function checkRut(rut: string): Promise<CheckRutResponse> {
  return apiRequest<CheckRutResponse>('/patients/check-rut', {
    method: 'POST',
    body: JSON.stringify({ rut }),
  });
}

export function publicBook(
  payload: PublicBookPayload,
): Promise<BookedAppointmentResponse> {
  return apiRequest<BookedAppointmentResponse>('/appointments/public-book', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

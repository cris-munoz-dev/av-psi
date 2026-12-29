import { ApiError, apiRequest } from './client';
import type { Modality } from './appointments';

export type AppointmentStatus =
  | 'BOOKED'
  | 'CANCELLED'
  | 'RESCHEDULED'
  | 'COMPLETED';

export interface AdminAppointment {
  id: string;
  patientId: string;
  date: string;
  durationMins: number;
  modality: Modality;
  status: AppointmentStatus;
  notesDecrypted: string | null;
  localDate: string;
  localTime: string;
  timezone: string;
  patient: {
    id: string;
    firstName: string;
    lastName: string;
  };
}

export interface AdminUpdateAppointmentPayload {
  date?: string;
  status?: AppointmentStatus;
  modality?: Modality;
  privateNotes?: string;
  reason?: string;
}

export interface AdminPatient {
  id: string;
  firstName: string;
  lastName: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export type HolidayType = 'NATIONAL' | 'REGIONAL' | 'CLINIC_CLOSURE';
export type HolidaySource = 'CALCULATED' | 'SYNCED' | 'MANUAL';

export interface HolidayEntry {
  id: string | null;
  date: string;
  name: string;
  type: HolidayType;
  source: HolidaySource;
  active: boolean;
}

export interface SyncHolidaysResult {
  year: number;
  total: number;
  created: number;
  updated: number;
  skipped: number;
}

export interface CreateHolidayPayload {
  date: string;
  name: string;
  type: HolidayType;
  active: boolean;
}

export interface UpdateHolidayPayload {
  date?: string;
  name?: string;
  type?: HolidayType;
  active?: boolean;
}

export interface AdminAvailabilityBlock {
  hour: number;
  modalities: Modality[];
}

export interface AdminAvailabilityConfig {
  days: number[];
  blocks: AdminAvailabilityBlock[];
  sessionDurationMinutes: number;
  excludedDates: string[];
}

export const DEFAULT_AVAILABILITY_CONFIG: AdminAvailabilityConfig = {
  days: [1, 2, 3, 4, 5],
  blocks: [10, 11, 12, 13, 14, 15, 16, 17, 18].map((hour) => ({
    hour,
    modalities: ['ONLINE', 'PRESENCIAL'],
  })),
  sessionDurationMinutes: 45,
  excludedDates: [],
};

export interface ContactSettings {
  email: string;
  phone: string;
}

export const DEFAULT_CONTACT_SETTINGS: ContactSettings = {
  email: 'alejandrav.psicologa@gmail.com',
  phone: '+56 9 9444 9094',
};

export function getAdminAppointments(
  signal?: AbortSignal,
): Promise<AdminAppointment[]> {
  return apiRequest<AdminAppointment[]>('/appointments', undefined, signal);
}

export function updateAdminAppointment(
  id: string,
  payload: AdminUpdateAppointmentPayload,
): Promise<AdminAppointment> {
  return apiRequest<AdminAppointment>(`/appointments/${id}/admin`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function getAdminPatients(
  signal?: AbortSignal,
): Promise<AdminPatient[]> {
  return apiRequest<AdminPatient[]>('/patients', undefined, signal);
}

export function listHolidays(
  year: number,
  signal?: AbortSignal,
): Promise<HolidayEntry[]> {
  return apiRequest<HolidayEntry[]>(`/holidays?year=${year}`, undefined, signal);
}

export function syncHolidays(year: number): Promise<SyncHolidaysResult> {
  return apiRequest<SyncHolidaysResult>('/holidays/sync', {
    method: 'POST',
    body: JSON.stringify({ year }),
  });
}

export function createHoliday(
  payload: CreateHolidayPayload,
): Promise<HolidayEntry> {
  return apiRequest<HolidayEntry>('/holidays', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateHoliday(
  id: string,
  payload: UpdateHolidayPayload,
): Promise<HolidayEntry> {
  return apiRequest<HolidayEntry>(`/holidays/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteHoliday(id: string): Promise<{ success: boolean }> {
  return apiRequest<{ success: boolean }>(`/holidays/${id}`, {
    method: 'DELETE',
  });
}

export async function getSettingOrNull<T>(
  key: string,
  signal?: AbortSignal,
): Promise<T | null> {
  try {
    return await apiRequest<T>(`/settings/${key}`, undefined, signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export function getAvailabilityConfig(
  signal?: AbortSignal,
): Promise<AdminAvailabilityConfig | null> {
  return getSettingOrNull<AdminAvailabilityConfig>('availability', signal);
}

export function updateAvailabilityConfig(
  value: AdminAvailabilityConfig,
): Promise<{ success: boolean }> {
  return apiRequest<{ success: boolean }>('/settings/availability', {
    method: 'PUT',
    body: JSON.stringify({ value }),
  });
}

export function getContactSettings(
  signal?: AbortSignal,
): Promise<ContactSettings | null> {
  return getSettingOrNull<ContactSettings>('contact', signal);
}

export function updateContactSettings(
  value: ContactSettings,
): Promise<{ success: boolean }> {
  return apiRequest<{ success: boolean }>('/settings/contact', {
    method: 'PUT',
    body: JSON.stringify({ value }),
  });
}

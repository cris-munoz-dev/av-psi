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

const API_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ??
  'http://localhost:3000';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function extractErrorMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null && 'message' in body) {
      const message = (body as { message: unknown }).message;
      if (Array.isArray(message)) {
        return message.map((item) => String(item)).join('. ');
      }
      if (typeof message === 'string') {
        return message;
      }
    }
  } catch {
    return `Error al comunicarse con el servidor (${response.status})`;
  }
  return `Error al comunicarse con el servidor (${response.status})`;
}

async function request<T>(
  path: string,
  init?: RequestInit,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    signal,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });

  if (!response.ok) {
    throw new ApiError(await extractErrorMessage(response), response.status);
  }

  return (await response.json()) as T;
}

export function getAvailability(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<CalendarAvailability> {
  const params = new URLSearchParams({ from, to });
  return request<CalendarAvailability>(
    `/appointments/available?${params.toString()}`,
    undefined,
    signal,
  );
}

export function checkRut(rut: string): Promise<CheckRutResponse> {
  return request<CheckRutResponse>('/patients/check-rut', {
    method: 'POST',
    body: JSON.stringify({ rut }),
  });
}

export function publicBook(
  payload: PublicBookPayload,
): Promise<BookedAppointmentResponse> {
  return request<BookedAppointmentResponse>('/appointments/public-book', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
